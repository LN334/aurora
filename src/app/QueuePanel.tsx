import { Icon } from "../ui/Icon";
import { Cover } from "../ui/Cover";
import { usePlayer } from "../features/player/store";
import { SOURCE_COLOR, SOURCE_LABEL, fmtDuration } from "../features/library/model";

/**
 * 播放队列浮层。它读的就是 store 里那一份 queue——
 * 用户点哪个列表，这里就是那个列表，不另存一份。
 */
export function QueuePanel({ onClose }: { onClose: () => void }) {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playQueue = usePlayer((s) => s.playQueue);

  return (
    <>
      <div className="queue-backdrop" onClick={onClose} />
      <aside className="queue-pop" aria-label="播放队列">
        <div className="queue-head">
          <span className="queue-title">播放队列</span>
          <span className="queue-count tnum">{queue.length}</span>
          <button className="icon-btn queue-close" aria-label="关闭队列" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="queue-list">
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
                    <span className="src-dot" style={{ background: SOURCE_COLOR[t.source] }} />
                    {SOURCE_LABEL[t.source]}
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
