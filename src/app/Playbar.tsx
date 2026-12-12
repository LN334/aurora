import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { Cover } from "../ui/Cover";
import { modeOf, usePlayer, type PlayMode } from "../features/player/store";
import { reloadStream } from "../features/player/engine";
import { isLocalQuality, qualityLabel, targetOf, usableTiers } from "../features/player/quality";
import { useSettings } from "../features/settings/store";
import { useAccounts } from "../features/account/useAccounts";
import { SOURCE_LABEL, fmtDuration } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";
import { useView } from "./view";
import { QueuePanel } from "./QueuePanel";
import { EqPanel } from "./EqPanel";
import { useCommentPanel } from "./commentPanel";

const MODE_LABEL: Record<PlayMode, string> = {
  order: "顺序播放",
  loop: "列表循环",
  one: "单曲循环",
  shuffle: "随机播放",
};

const MODE_ICON: Record<PlayMode, "order" | "repeat" | "repeatOne" | "shuffle"> = {
  order: "order",
  loop: "repeat",
  one: "repeatOne",
  shuffle: "shuffle",
};

export function Playbar() {
  const track = usePlayer((s) => s.track);
  const playing = usePlayer((s) => s.playing);
  const roaming = usePlayer((s) => s.roaming);
  const progress = usePlayer((s) => s.progress);
  const quality = usePlayer((s) => s.quality);
  const trial = usePlayer((s) => s.trial);
  /* 取流要几秒：按钮上给个转圈，用户才知道点了在动。 */
  /* 等取流和等缓冲对用户是一回事：按下去没动静。所以共用同一个环。 */
  const loading = usePlayer((s) => s.loading || s.buffering);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const setRoam = usePlayer((s) => s.setRoam);
  const like = usePlayer((s) => s.like);
  const liked = usePlayer((s) => s.likes.some((t) => t.id === track.id));
  const mode = usePlayer((s) => modeOf(s.shuffle, s.repeat));
  const cycleMode = usePlayer((s) => s.cycleMode);
  const seek = usePlayer((s) => s.seek);
  const muted = usePlayer((s) => s.muted);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const setView = useView((s) => s.setView);
  const volume = useSettings((s) => s.value.volume);
  const byProvider = useSettings((s) => s.value.qualityByProvider);
  const fallbackQuality = useSettings((s) => s.value.quality);
  /* 开关搬去设置以后，关着就不该给入口：按钮直接禁用。 */
  const eqEnabled = useSettings((s) => s.value.eqEnabled);
  /* 这一档实际从哪家取到，就按那家列档位：母带只出现在网易云上。 */
  const providerId = usePlayer((s) => s.qualityProvider) ?? track.source;
  const targetQuality = targetOf(byProvider, fallbackQuality, providerId);
  const { accounts } = useAccounts();
  /* 只列这个账号拿得到的档；拿不到的档放进来，就只剩「选了之后静默降级」。 */
  const tiers = usableTiers(providerId, accounts[providerId] ?? null);
  /* 权限变了时，菜单选中项落到还有的最高一档。 */
  const menuKey = tiers.some((tier) => tier.key === targetQuality)
    ? targetQuality
    : tiers[tiers.length - 1]?.key ?? targetQuality;
  const patch = useSettings((s) => s.patch);

  const [qOpen, setQOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const setCommentOpen = useCommentPanel((s) => s.setOpen);
  const [eqOpen, setEqOpen] = useState(false);
  /* 桌面歌词窗的开关归主进程管，这里只跟着广播走，免得两处各记一份。 */
  const [lyricOpen, setLyricOpen] = useState(false);

  useEffect(() => {
    void window.aurora?.lyric.state().then((s) => setLyricOpen(s.open));
    return window.aurora?.lyric.onStatus((s) => setLyricOpen(s.open));
  }, []);
  /* 拖进度时先动界面，松手才真的跳：一秒里几十次 seek 会让播放器抖。 */
  const [scrub, setScrub] = useState<number | null>(null);
  /* 拖动中即使指针离开喇叭区域也保持音量条展开。 */
  const [volDrag, setVolDrag] = useState(false);
  /* 滚轮可能在一帧内连发，patch 是异步落盘的，基准值得自己累加。 */
  const volRef = useRef(volume);
  useEffect(() => {
    volRef.current = volume;
  }, [volume]);
  const shown = scrub ?? progress;
  /* 悬停在进度条上时给目标时间；拖动时沿用 scrub，两者只取一个。 */
  const [hover, setHover] = useState<number | null>(null);
  const preview = scrub ?? hover;

  const ratioAt = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  /* 一首都没在放：不挂演示曲目，整条收成底部那条 6px 细线，这里只留空壳。 */
  if (!track.id) {
    return <footer className="playbar" />;
  }

  const elapsed = Math.floor(track.duration * progress);
  const volLevel = muted ? 0 : volume;

  return (
    <footer className={"playbar" + (roaming ? " is-roam" : "")}>
      <div
        className={"pb-progress" + (scrub !== null ? " is-scrub" : "")}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setScrub(ratioAt(e.currentTarget, e.clientX));
        }}
        onPointerMove={(e) => {
          const ratio = ratioAt(e.currentTarget, e.clientX);
          setHover(ratio);
          if (scrub !== null) setScrub(ratio);
        }}
        onPointerUp={(e) => {
          if (scrub === null) return;
          seek(ratioAt(e.currentTarget, e.clientX));
          setScrub(null);
        }}
        onPointerCancel={() => setScrub(null)}
        onPointerLeave={() => setHover(null)}
      >
        <div className="track">
          <div className="track-fill" style={{ width: shown * 100 + "%" }} />
          <span className="track-dot" style={{ left: shown * 100 + "%" }} />
        </div>
        {/* 条子只有 4px，看不出拖到哪；悬停与拖动都给个贴指针的时间。 */}
        {preview !== null && track.duration > 0 && (
          <span className="pb-tip" style={{ left: preview * 100 + "%" }}>
            {fmtDuration(track.duration * preview)}
          </span>
        )}
      </div>

      <div className="now">
        <button className="now-cover" aria-label="打开播放页" onClick={() => setView("now")}>
          <Cover seed={track.album} src={track.cover} size={46} radius={10} />
          <span className="now-cover-hover">
            <Icon name="expand" size={15} />
          </span>
        </button>

        <button className="now-meta now-link" onClick={() => setView("now")}>
          <div className="now-title">{track.title}</div>
          <div className="now-sub">
            <span className="now-artist">{track.artist}</span>
            <span className="now-dot" />
            <span className="now-src">
              <ProviderLogos ids={[track.source]} size={12} />
            </span>
            {roaming ? (
              <>
                <span className="now-dot" />
                <span className="now-src roam">
                  <Icon name="radio" size={10} />
                  漫游
                </span>
              </>
            ) : null}
          </div>
        </button>

        <button
          className={"icon-btn heart-btn" + (liked ? " on" : "")}
          aria-label="喜欢"
          onClick={() => like(track)}
        >
          <Icon name="heart" size={16} />
        </button>
      </div>

      <div className="transport">
        <div className="transport-row">
          <div className="transport-side left">
            {!roaming && (
              <button
                className={"icon-btn" + (mode !== "order" ? " on-accent" : "")}
                data-act="mode"
                aria-label={MODE_LABEL[mode]}
                title={MODE_LABEL[mode]}
                onClick={cycleMode}
              >
                <Icon name={MODE_ICON[mode]} size={16} />
              </button>
            )}
            <button className="icon-btn" aria-label="上一首" onClick={prev}>
              <Icon name="prev" size={19} />
            </button>
          </div>

          <button
            className={"play-btn" + (loading ? " is-loading" : "")}
            aria-label={playing ? "暂停" : "播放"}
            aria-busy={loading}
            onClick={toggle}
          >
            <Icon name={playing ? "pause" : "play"} size={16} filled style={{ marginLeft: playing ? 0 : 2 }} />
          </button>

          <div className="transport-side right">
            <button className="icon-btn" aria-label="下一首" onClick={next}>
              <Icon name="next" size={19} />
            </button>
            {roaming && (
              <button
                className="icon-btn roam-toggle on"
                data-act="roam"
                aria-label="退出漫游"
                title="退出漫游"
                onClick={() => setRoam(false)}
              >
                <Icon name="radio" size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="tools">
        {trial && (
          <span className="pb-trial" title="这首只有试听片段（没购买或没登录）">
            试听
          </span>
        )}
        {quality && (
          <span className="pb-quality-wrap">
            <button
              className="pb-quality"
              data-act="quality"
              aria-label="切换音质"
              title="切换音质"
              onClick={() => setQOpen((v) => !v)}
            >
              {qualityLabel(quality)}
            </button>
            {qOpen && (
              <>
                <div className="q-mask" onClick={() => setQOpen(false)} />
                <div className="q-menu" role="menu">
                  <p className="q-head">音质 · {SOURCE_LABEL[providerId as keyof typeof SOURCE_LABEL] ?? ""}</p>
                  {tiers.map((q) => (
                    <button
                      key={q.key}
                      className={"q-item" + (q.key === menuKey ? " on" : "")}
                      data-quality={q.key}
                      role="menuitem"
                      onClick={() => {
                        setQOpen(false);
                        if (q.key === menuKey) return;
                        void patch({ qualityByProvider: { ...byProvider, [providerId]: q.key } }).then(() =>
                          void reloadStream(usePlayer.getState().track),
                        );
                      }}
                    >
                      <span className="q-name">{q.label}</span>
                      <span className="q-note">{q.note}</span>
                    </button>
                  ))}
                  <p className="q-foot">
                    {isLocalQuality(quality)
                      ? "正在播放本地文件，切换后重新取流。"
                      : "当前实际档位：" + (qualityLabel(quality))}
                  </p>
                </div>
              </>
            )}
          </span>
        )}
        <span className="pb-time tnum">
          {fmtDuration(elapsed)} / {fmtDuration(track.duration)}
        </span>
        <button
          className={"icon-btn" + (lyricOpen ? " on-accent" : "")}
          data-act="lyric-window"
          aria-label="桌面歌词"
          title="桌面歌词"
          onClick={() => void window.aurora?.lyric.toggle().then(setLyricOpen)}
        >
          <Icon name="desktopLyric" size={16} />
        </button>
        <button
          className="icon-btn"
          data-act="comments"
          aria-label="评论"
          title="评论"
          onClick={() => setCommentOpen(true)}
        >
          <Icon name="comment" size={16} />
        </button>
        <button
          className={"icon-btn" + (eqOpen ? " on-accent" : "")}
          data-act="eq"
          aria-label="均衡器"
          title={eqEnabled ? "均衡器" : "均衡器已在设置里关闭"}
          disabled={!eqEnabled}
          onClick={() => {
            setEqOpen((v) => !v);
            setQueueOpen(false);
          }}
        >
          <Icon name="sliders" size={16} />
        </button>
        <button
          className={"icon-btn" + (queueOpen ? " on-accent" : "")}
          data-act="queue"
          aria-label="队列"
          title="播放队列"
          onClick={() => {
            setQueueOpen((v) => !v);
            setEqOpen(false);
          }}
        >
          <Icon name="queue" size={16} />
        </button>
        <div
          className={"vol" + (volDrag ? " is-drag" : "")}
          onWheel={(e) => {
            const next = Math.min(1, Math.max(0, volRef.current + (e.deltaY < 0 ? 0.05 : -0.05)));
            volRef.current = next;
            void patch({ volume: Number(next.toFixed(2)) });
            if (muted) toggleMute();
          }}
        >
          <button
            className="icon-btn"
            data-act="mute"
            aria-label={muted ? "取消静音" : "静音"}
            title={muted ? "取消静音" : "静音"}
            onClick={toggleMute}
          >
            <Icon name={muted || volume === 0 ? "volumeMute" : "volume"} size={16} />
          </button>
          <div
            className="vol-track"
            role="presentation"
            title={Math.round(volLevel * 100) + "%"}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setVolDrag(true);
              void patch({ volume: ratioAt(e.currentTarget, e.clientX) });
              if (muted) toggleMute();
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              void patch({ volume: ratioAt(e.currentTarget, e.clientX) });
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              setVolDrag(false);
            }}
            onPointerCancel={() => setVolDrag(false)}
          >
            <div className="vol-fill" style={{ width: volLevel * 100 + "%" }} />
          </div>
        </div>
      </div>

      {queueOpen && <QueuePanel onClose={() => setQueueOpen(false)} />}
      {eqOpen && <EqPanel onClose={() => setEqOpen(false)} />}
    </footer>
  );
}
