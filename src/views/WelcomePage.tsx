import { useState } from "react";
import { useSettings } from "../features/settings/store";

/**
 * 第一次启动：问用户从哪些平台取歌。
 *
 * 默认一家都不勾 —— 不替用户决定从谁家推流。勾上的平台才参与搜索、榜单、
 * 推荐与取流；没勾的在主进程那层就被拦掉，不会偷偷握手。
 */
type Choice = {
  id: string;
  name: string;
  desc: string;
  color: string;
};

const PLATFORMS: Choice[] = [
  { id: "netease", name: "网易云音乐", desc: "搜索 · 播放 · 榜单 · 每日推荐", color: "#e8493c" },
  { id: "qq", name: "QQ 音乐", desc: "搜索 · 播放 · 榜单", color: "#2ec27e" },
  { id: "kugou", name: "酷狗音乐", desc: "搜索 · 播放 · 榜单", color: "#2f9bf0" },
  { id: "qishui", name: "汽水音乐", desc: "搜索 · 播放 · 推荐", color: "#ff4d6d" },
  { id: "bilibili", name: "B 站", desc: "搜索 · 播放", color: "#fb7299" },
];

export function WelcomePage() {
  const patch = useSettings((s) => s.patch);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const finish = async (enabled: string[]) => {
    setBusy(true);
    await patch({ enabledProviders: enabled, onboarded: true });
  };

  return (
    <div className="wlc">
      <div className="wlc-panel">
        <p className="wlc-kicker">第一次使用</p>
        <h1 className="wlc-title">从哪些平台取歌</h1>
        <p className="wlc-sub">
          勾选的平台用于搜索、榜单与推荐；之后可在「设置 → 音源」调整。
        </p>

        <div className="wlc-list">
          {PLATFORMS.map((p) => {
            const on = picked.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={"wlc-row" + (on ? " on" : "")}
                data-platform={p.id}
                onClick={() => toggle(p.id)}
              >
                <span className="wlc-dot" style={{ background: p.color }} />
                <span className="wlc-name">{p.name}</span>
                <span className="wlc-desc">{p.desc}</span>
                <span className={"wlc-box" + (on ? " on" : "")}>{on ? "✓" : ""}</span>
              </button>
            );
          })}
        </div>

        <div className="wlc-foot">
          <button
            type="button"
            className="wlc-go"
            data-act="start"
            disabled={picked.length === 0 || busy}
            onClick={() => void finish(picked)}
          >
            开始使用
          </button>
          <button type="button" className="wlc-skip" data-act="later" onClick={() => void finish([])}>
            稍后再选
          </button>
        </div>
      </div>
    </div>
  );
}
