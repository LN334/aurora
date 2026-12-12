import { Icon } from "../ui/Icon";
import { Cover } from "../ui/Cover";
import { usePlayer } from "../features/player/store";
import { fmtDuration } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";

/**
 * 播放队列浮层。它读的就是 store 里那一份 queue——
 * 用户点哪个列表，这里就是那个列表，不另存一份。
 */
export function QueuePanel({ onClose }: { onClose: () => void }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playQueue = usePlayer((s) => s.playQueue);
  const clearQueue = usePlayer((s) => s.clearQueue);

  return (
    <>
      <div className="queue-backdrop" onClick={onClose} />
      <aside className="queue-pop" aria-label="播放队列">
        <div className="queue-head">
          <span className="queue-title">播放队列</span>
          <span className="queue-count tnum">{queue.length}</span>
          {queue.length > 0 && (
            <button className="queue-clear" onClick={clearQueue}>
              清空
            </button>
          )}
          <button className="icon-btn queue-close" aria-label="关闭队列" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="queue-list">
          {queue.length === 0 && <p className="queue-empty">队列是空的</p>}
          {queue.map((t, i) => (
            <button
              key={t.id + i}
              className={"queue-row" + (i === index ? " on" : "")}
              onClick={() => playQueue(queue, i)}
            >
              <span className="queue-idx tnum">{String(i + 1).padStart(2, "0")}</span>
              <Cover seed={t.title} src={t.cover} size={32} radius={7} />
              <span className="queue-text">
                <span className="queue-name">{t.title}</span>
                <span className="queue-sub">
                  {t.artist} ·{" "}
                  <span className="src-tag">
                    <ProviderLogos ids={[t.source]} size={12} />
                  </span>
                </span>
              </span>
              <span className="queue-dur tnum">{fmtDuration(t.duration)}</span>
              {i === index && <span className="queue-playing" />}
            </button>
          ))}
        </div>
      </aside>
    </>
  );
}
