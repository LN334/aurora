; 安装器对桌面与开始菜单快捷方式的处理。
;
; createDesktopShortcut 置 false，桌面链接由这里自己建：electron-builder 在
; createDesktopShortcut 为 true 时把创建逻辑包进 addDesktopLink 宏，升级走
; keepShortcuts 分支——只重命名旧链接、不重建已经丢掉的。我们自己写一份，
; 时间点落在「首装，且桌面上确实没有」。
;
; 升级一律不碰桌面。有人会把图标收进桌面整理器或自己建的文件夹，$DESKTOP\Aurora.lnk
; 因此不存在；每次升级再补一份，桌面上就会越积越多。
;
; 开始菜单反过来：它没有「收起来」这种用法，缺了就是真的缺了。electron-builder
; 的 keepShortcuts 对缺失的旧链接什么都不做，一次卸载残留或手动清理之后，后面
; 每次更新都不会再出现——所以这里补回来。
!macro customInstall
  ; 桌面快捷方式：只在首装时建，升级完全不碰。
  ${ifNot} ${isUpdated}
    ${ifNot} ${FileExists} "$DESKTOP\${SHORTCUT_NAME}.lnk"
      CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      ; 把 appId 写进 .lnk：任务栏固定、通知归组都认这个，和主进程
      ; app.setAppUserModelId("com.aurora.player") 必须一致。
      WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
    ${endIf}
  ${endIf}

  ; 开始菜单快捷方式：缺了就补，升级也补。
  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    ${ifNot} ${FileExists} "$newStartMenuLink"
      !insertmacro createMenuDirectory
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    ${endIf}
  !endif

  ; 商店/资源管理器缓存不会自己知道 .lnk 变了，通知一次。
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

; ---------------------------------------------------------------------------
; 卸载时问一句要不要连数据一起删。
;
; deleteAppDataOnUninstall 保持 false：卸载默认只删程序，登录态、曲库索引、设置都
; 留在用户数据目录，重装回来接着用。但有人卸载就是为了清干净，不该逼他自己去翻
; 隐藏目录。
;
; 目录名不能写 ${APP_FILENAME}（= 产品名 Aurora）——主进程在 electron/main.ts:35
; 明确 setPath("userData", appData/Aurora2)，实际落在 %APPDATA%\Aurora2。写错了
; 这段会永远命中不到，提示悄无声息地消失。
;
; 默认按钮是「否」（MB_DEFBUTTON2 + /SD IDNO），连点回车或静默卸载都不会误删。
; ---------------------------------------------------------------------------
!macro customUnInstall
  ; electron 的数据在当前用户的 roaming 下，即使安装是给所有用户装的。
  ${if} $installMode == "all"
    SetShellVarContext current
  ${endif}

  IfFileExists "$APPDATA\Aurora2\*.*" 0 aurora_skipUserData
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
    "是否一并删除账号与设置？$\r$\n$\r$\n保存在：$APPDATA\Aurora2$\r$\n$\r$\n选「否」则保留，下次安装会自动接着用。" \
    /SD IDNO IDYES aurora_deleteUserData
  Goto aurora_skipUserData

  aurora_deleteUserData:
    RMDir /r "$APPDATA\Aurora2"

  aurora_skipUserData:
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endif}
!macroend

; ---------------------------------------------------------------------------
; 安装程序被放进安装目录里时拦下。
;
; electron-builder 判断「应用是否在运行」是按进程路径是否以 $INSTDIR 开头匹配的。
; 一个放在 $INSTDIR 里的安装程序会把自己认成「正在运行的 Aurora」，然后老老实实
; 等自己退出——界面永远卡在「正在关闭」，而且看不出原因。先查自己在哪，是就提示
; 挪走。
;
; 定义 customCheckAppRunning 会跳过模板自己 include 的 getProcessInfo.nsh，所以
; 这里得把它和 pid 变量一起带进来。
; ---------------------------------------------------------------------------
!ifndef BUILD_UNINSTALLER
  !include "getProcessInfo.nsh"
  Var pid

  !macro customCheckAppRunning
    StrLen $R0 "$INSTDIR\"
    StrCpy $R1 "$EXEDIR\" $R0
    ${if} $R1 == "$INSTDIR\"
      MessageBox MB_OK|MB_ICONSTOP \
        "安装程序位于安装目录内：$\r$\n$INSTDIR$\r$\n$\r$\n请把它移到其他位置（例如桌面或下载文件夹）后再运行。" \
        /SD IDOK
      Quit
    ${endif}

    !insertmacro IS_POWERSHELL_AVAILABLE
    !insertmacro _CHECK_APP_RUNNING
  !macroend
!endif
