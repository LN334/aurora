using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Windows.Media;
using Windows.Storage;
using Windows.Storage.Streams;

/// 原生 SMTC 宿主。
///
/// 为什么不是在主进程里直接调 WinRT：Electron 的主进程是 Node，没有 WinRT 互操作；
/// Chromium 自己的 Media Session 桥只能覆盖 navigator.mediaSession 那一层，
/// 系统音量弹窗里认的 SourceAppUserModelId 也不受控。这里用一个 .NET Framework 4.8
/// 的小 EXE 单独持有 SMTC 会话，进程身份与主程序共用同一个 AUMID，
/// 按钮、元数据、封面、拖动、倍速、随机、循环全部走 stdin/stdout 的 JSON 行协议。
internal static class SmtcHelper
{
    [ComImport, Guid("ddb0472d-c911-4a1f-86d9-dc3d71a95f5a"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    private interface ISmtcInterop
    {
        [PreserveSig]
        int GetForWindow(IntPtr hwnd, ref Guid riid, [MarshalAs(UnmanagedType.IInspectable)] out object smtc);
    }

    [DllImport("combase.dll", PreserveSig = true)]
    private static extern int RoGetActivationFactory(
        [MarshalAs(UnmanagedType.HString)] string classId, ref Guid iid, out IntPtr factory);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    private const string AppUserModelId = "com.aurora.player";

    private static Form form;
    private static SystemMediaTransportControls smtc;
    private static StreamWriter output;
    private static readonly object outputLock = new object();
    private static readonly Dictionary<string, RandomAccessStreamReference> thumbCache =
        new Dictionary<string, RandomAccessStreamReference>(StringComparer.OrdinalIgnoreCase);
    private static string pendingCover;

    [STAThread]
    private static void Main()
    {
        SetCurrentProcessExplicitAppUserModelID(AppUserModelId);
        Application.EnableVisualStyles();

        output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        output.AutoFlush = true;

        // 隐藏窗只为一件事：给 SMTC 一个能跑消息泵的窗口线程。
        // 实测没有消息泵时 GetForWindow 能成功，但系统会话列表里根本不会出现这一项。
        form = new Form();
        form.ShowInTaskbar = false;
        form.FormBorderStyle = FormBorderStyle.None;
        form.Opacity = 0;
        form.StartPosition = FormStartPosition.Manual;
        form.Location = new System.Drawing.Point(-2000, -2000);
        form.Size = new System.Drawing.Size(1, 1);
        form.Show();

        try
        {
            smtc = CreateForWindow(form.Handle);
        }
        catch (Exception ex)
        {
            Emit("{\"t\":\"error\",\"message\":" + Quote(ex.Message) + "}");
            return;
        }

        smtc.IsEnabled = true;
        smtc.IsPlayEnabled = true;
        smtc.IsPauseEnabled = true;
        smtc.IsNextEnabled = true;
        smtc.IsPreviousEnabled = true;
        smtc.PlaybackStatus = MediaPlaybackStatus.Stopped;
        smtc.DisplayUpdater.Type = MediaPlaybackType.Music;
        smtc.DisplayUpdater.Update();

        smtc.ButtonPressed += OnButtonPressed;
        smtc.PlaybackPositionChangeRequested += OnPositionRequested;
        smtc.PlaybackRateChangeRequested += OnRateRequested;
        smtc.ShuffleEnabledChangeRequested += OnShuffleRequested;
        smtc.AutoRepeatModeChangeRequested += OnRepeatRequested;

        Thread reader = new Thread(ReadLoop);
        reader.IsBackground = true;
        reader.Start();

        Emit("{\"t\":\"ready\"}");
        Application.Run(form);
    }

    private static SystemMediaTransportControls CreateForWindow(IntPtr hwnd)
    {
        Guid iidInterop = new Guid("ddb0472d-c911-4a1f-86d9-dc3d71a95f5a");
        IntPtr factory;
        int hr = RoGetActivationFactory("Windows.Media.SystemMediaTransportControls", ref iidInterop, out factory);
        if (hr < 0) throw new COMException("RoGetActivationFactory 0x" + hr.ToString("X8"), hr);

        ISmtcInterop interop = (ISmtcInterop)Marshal.GetObjectForIUnknown(factory);
        Guid iidSmtc = new Guid("99fa3ff4-1742-42a6-902e-087d41f965ec");
        object value;
        hr = interop.GetForWindow(hwnd, ref iidSmtc, out value);
        if (hr < 0) throw new COMException("GetForWindow 0x" + hr.ToString("X8"), hr);
        return (SystemMediaTransportControls)value;
    }

    private static void ReadLoop()
    {
        try
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                if (line.Length == 0) continue;
                Dictionary<string, object> message;
                try
                {
                    message = Json.ParseObject(line);
                }
                catch (Exception ex)
                {
                    Emit("{\"t\":\"error\",\"message\":" + Quote("bad json: " + ex.Message) + "}");
                    continue;
                }
                if (form != null && form.IsHandleCreated)
                {
                    form.BeginInvoke(new Action<Dictionary<string, object>>(Apply), message);
                }
            }
        }
        catch (Exception)
        {
            /* 父进程关掉 stdin 是正常退出路径 */
        }
        if (form != null && form.IsHandleCreated && !form.IsDisposed)
        {
            try { form.BeginInvoke(new Action(Quit)); } catch (Exception) { }
        }
    }

    private static void Apply(Dictionary<string, object> message)
    {
        if (smtc == null) return;
        string kind = Json.GetString(message, "t");

        if (kind == "quit")
        {
            Quit();
            return;
        }
        if (kind != "state") return;

        string title = Json.GetString(message, "title");
        string artist = Json.GetString(message, "artist");
        string cover = Json.GetString(message, "cover");
        /* MusicDisplayProperties 没有 Album：SMTC 的展示层只认标题与艺人。 */
        bool metaChanged = title != smtc.DisplayUpdater.MusicProperties.Title
            || artist != smtc.DisplayUpdater.MusicProperties.Artist;

        if (title != null) smtc.DisplayUpdater.MusicProperties.Title = title;
        if (artist != null) smtc.DisplayUpdater.MusicProperties.Artist = artist;

        string status = Json.GetString(message, "status");
        if (status == "playing") smtc.PlaybackStatus = MediaPlaybackStatus.Playing;
        else if (status == "paused") smtc.PlaybackStatus = MediaPlaybackStatus.Paused;
        else if (status == "stopped") smtc.PlaybackStatus = MediaPlaybackStatus.Stopped;

        smtc.IsPlayEnabled = Json.GetBool(message, "canPlay", true);
        smtc.IsPauseEnabled = Json.GetBool(message, "canPause", true);
        smtc.IsNextEnabled = Json.GetBool(message, "canNext", false);
        smtc.IsPreviousEnabled = Json.GetBool(message, "canPrev", false);

        bool shuffle = Json.GetBool(message, "shuffle", false);
        smtc.ShuffleEnabled = shuffle;

        string repeat = Json.GetString(message, "repeat");
        if (repeat == "one") smtc.AutoRepeatMode = MediaPlaybackAutoRepeatMode.Track;
        else if (repeat == "all") smtc.AutoRepeatMode = MediaPlaybackAutoRepeatMode.List;
        else if (repeat == "off") smtc.AutoRepeatMode = MediaPlaybackAutoRepeatMode.None;

        double rate = Json.GetDouble(message, "rate", 1);
        if (rate > 0) smtc.PlaybackRate = rate;

        if (cover != pendingCover) SetCover(cover);
        if (metaChanged) smtc.DisplayUpdater.Update();
    }

    private static void SetCover(string path)
    {
        pendingCover = path;
        if (string.IsNullOrEmpty(path))
        {
            smtc.DisplayUpdater.Thumbnail = null;
            smtc.DisplayUpdater.Update();
            return;
        }
        RandomAccessStreamReference cached;
        if (thumbCache.TryGetValue(path, out cached))
        {
            smtc.DisplayUpdater.Thumbnail = cached;
            smtc.DisplayUpdater.Update();
            return;
        }
        try
        {
            /* 不用 AsTask()：那要求 csc 引用 Windows.winmd 聚合程序集，
               而系统只装了按命名空间拆分的 WinMetadata。走 Completed 回调即可。 */
            Windows.Foundation.IAsyncOperation<StorageFile> op = StorageFile.GetFileFromPathAsync(path);
            op.Completed = delegate (Windows.Foundation.IAsyncOperation<StorageFile> info, Windows.Foundation.AsyncStatus status)
            {
                if (status != Windows.Foundation.AsyncStatus.Completed) return;
                try
                {
                    RandomAccessStreamReference thumb = RandomAccessStreamReference.CreateFromFile(info.GetResults());
                    form.BeginInvoke(new Action(delegate
                    {
                        thumbCache[path] = thumb;
                        if (pendingCover == path && smtc != null)
                        {
                            smtc.DisplayUpdater.Thumbnail = thumb;
                            smtc.DisplayUpdater.Update();
                        }
                    }));
                }
                catch (Exception)
                {
                    /* 封面取不到就不给缩略图，会话本身不受影响 */
                }
            };
        }
        catch (Exception)
        {
            /* 同上 */
        }
    }

    private static void Quit()
    {
        try
        {
            if (smtc != null)
            {
                smtc.IsEnabled = false;
                smtc.DisplayUpdater.ClearAll();
            }
        }
        catch (Exception) { }
        if (form != null && !form.IsDisposed) form.Close();
        Application.Exit();
    }

    private static void OnButtonPressed(SystemMediaTransportControls sender, SystemMediaTransportControlsButtonPressedEventArgs args)
    {
        Emit("{\"t\":\"button\",\"button\":" + Quote(args.Button.ToString()) + "}");
    }

    private static void OnPositionRequested(SystemMediaTransportControls sender, PlaybackPositionChangeRequestedEventArgs args)
    {
        Emit("{\"t\":\"seek\",\"position\":" + args.RequestedPlaybackPosition.TotalSeconds.ToString("0.###", CultureInfo.InvariantCulture) + "}");
    }

    private static void OnRateRequested(SystemMediaTransportControls sender, PlaybackRateChangeRequestedEventArgs args)
    {
        Emit("{\"t\":\"rate\",\"rate\":" + args.RequestedPlaybackRate.ToString("0.###", CultureInfo.InvariantCulture) + "}");
    }

    private static void OnShuffleRequested(SystemMediaTransportControls sender, ShuffleEnabledChangeRequestedEventArgs args)
    {
        Emit("{\"t\":\"shuffle\",\"enabled\":" + (args.RequestedShuffleEnabled ? "true" : "false") + "}");
    }

    private static void OnRepeatRequested(SystemMediaTransportControls sender, AutoRepeatModeChangeRequestedEventArgs args)
    {
        string mode = "none";
        if (args.RequestedAutoRepeatMode == MediaPlaybackAutoRepeatMode.Track) mode = "one";
        else if (args.RequestedAutoRepeatMode == MediaPlaybackAutoRepeatMode.List) mode = "all";
        Emit("{\"t\":\"repeat\",\"mode\":" + Quote(mode) + "}");
    }

    private static void Emit(string json)
    {
        if (output == null) return;
        lock (outputLock)
        {
            try { output.WriteLine(json); }
            catch (Exception) { }
        }
    }

    private static string Quote(string value)
    {
        if (value == null) return "null";
        StringBuilder sb = new StringBuilder(value.Length + 8);
        sb.Append('"');
        foreach (char c in value)
        {
            if (c == '"' || c == '\\') sb.Append('\\').Append(c);
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < ' ') { }
            else sb.Append(c);
        }
        sb.Append('"');
        return sb.ToString();
    }

    /// 只解析协议里用到的那一层对象：字符串、数字、布尔、null。
    private static class Json
    {
        public static Dictionary<string, object> ParseObject(string text)
        {
            int index = 0;
            Dictionary<string, object> map = ParseObjectAt(text, ref index);
            SkipSpace(text, ref index);
            if (index < text.Length) throw new FormatException("尾随内容 @" + index);
            return map;
        }

        private static Dictionary<string, object> ParseObjectAt(string text, ref int index)
        {
            SkipSpace(text, ref index);
            if (index >= text.Length || text[index] != '{') throw new FormatException("应为 {");
            index++;
            Dictionary<string, object> map = new Dictionary<string, object>();
            SkipSpace(text, ref index);
            if (index < text.Length && text[index] == '}') { index++; return map; }
            while (true)
            {
                SkipSpace(text, ref index);
                string key = ParseString(text, ref index);
                SkipSpace(text, ref index);
                if (index >= text.Length || text[index] != ':') throw new FormatException("应为 :");
                index++;
                SkipSpace(text, ref index);
                map[key] = ParseValue(text, ref index);
                SkipSpace(text, ref index);
                if (index < text.Length && text[index] == ',') { index++; continue; }
                if (index < text.Length && text[index] == '}') { index++; return map; }
                throw new FormatException("应为 , 或 }");
            }
        }

        private static object ParseValue(string text, ref int index)
        {
            SkipSpace(text, ref index);
            if (index >= text.Length) throw new FormatException("值缺失");
            char c = text[index];
            if (c == '"') return ParseString(text, ref index);
            if (text.Substring(index).StartsWith("true")) { index += 4; return true; }
            if (text.Substring(index).StartsWith("false")) { index += 5; return false; }
            if (text.Substring(index).StartsWith("null")) { index += 4; return null; }
            int start = index;
            while (index < text.Length && ("+-0123456789.eE".IndexOf(text[index]) >= 0)) index++;
            if (start == index) throw new FormatException("未知值 @" + index);
            return double.Parse(text.Substring(start, index - start), CultureInfo.InvariantCulture);
        }

        private static string ParseString(string text, ref int index)
        {
            if (index >= text.Length || text[index] != '"') throw new FormatException("应为字符串");
            index++;
            StringBuilder sb = new StringBuilder();
            while (index < text.Length)
            {
                char c = text[index++];
                if (c == '"') return sb.ToString();
                if (c != '\\') { sb.Append(c); continue; }
                if (index >= text.Length) break;
                char escape = text[index++];
                if (escape == 'n') sb.Append('\n');
                else if (escape == 'r') sb.Append('\r');
                else if (escape == 't') sb.Append('\t');
                else if (escape == 'u' && index + 3 < text.Length)
                {
                    sb.Append((char)int.Parse(text.Substring(index, 4), NumberStyles.HexNumber));
                    index += 4;
                }
                else sb.Append(escape);
            }
            throw new FormatException("字符串未闭合");
        }

        private static void SkipSpace(string text, ref int index)
        {
            while (index < text.Length && char.IsWhiteSpace(text[index])) index++;
        }

        public static string GetString(Dictionary<string, object> map, string key)
        {
            object value;
            return map.TryGetValue(key, out value) ? value as string : null;
        }

        public static bool GetBool(Dictionary<string, object> map, string key, bool fallback)
        {
            object value;
            if (!map.TryGetValue(key, out value)) return fallback;
            if (value is bool) return (bool)value;
            return fallback;
        }

        public static double GetDouble(Dictionary<string, object> map, string key, double fallback)
        {
            object value;
            if (!map.TryGetValue(key, out value)) return fallback;
            if (value is double) return (double)value;
            return fallback;
        }
    }
}
