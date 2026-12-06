import { useEffect } from "react";
import { usePlayer } from "../features/player/store";

/**
 * 一句话提示：播放条上方右侧，一句话加一个动作，到点自动收起。
 * tone 只决定语气，不参与视觉；语义靠文案说清。
 *
 * 取流失败、需要登录、平台未启用都走这一条通道——点了没声必须有回音。
 */
export function Notice() {
  const notice = usePlayer((s) => s.notice);
  const setNotice = usePlayer((s) => s.setNotice);

  useEffect(() => {
    if (!notice) return;
    const ttl = notice.ttl ?? (notice.action ? 8000 : 4500);
    if (ttl === 0) return;
    const timer = window.setTimeout(() => setNotice(null), ttl);
    return () => window.clearTimeout(timer);
  }, [notice, setNotice]);

  if (!notice) return null;
  const tone = notice.tone ?? "info";
  return (
    <div className={"notice notice--" + tone} role="status">
      <span className="notice-text">{notice.text}</span>
      {notice.action ? (
        <button
          className="notice-act"
          type="button"
          data-act="notice-action"
          onClick={() => {
            notice.action?.onClick();
            setNotice(null);
          }}
        >
          {notice.action.label}
        </button>
      ) : null}
    </div>
  );
}
