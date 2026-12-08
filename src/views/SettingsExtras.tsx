import { useEffect, useState } from "react";
import { useSettings } from "../features/settings/store";
import { usePlayer } from "../features/player/store";
import { EQ_PRESETS } from "../features/player/eq";

/** 与主进程 electron/settings.ts 的 LYRIC_SIZES 一致。 */
const LYRIC_SIZES = [20, 24, 28, 32, 36];
/** 与 src/features/player/engine.ts 的 RATES 一致。 */
const RATES = [0.75, 1, 1.25, 1.5, 2];

/** 外观页：桌面歌词窗的开关、锁定、字号与译文。 */
export function LyricSettings() {
  const value = useSettings((s) => s.value);
  const patch = useSettings((s) => s.patch);
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(value.lyricLocked);

  useEffect(() => {
    void window.aurora?.lyric.state().then((state) => {
      setOpen(state.open);
      setLocked(state.locked);
    });
  }, []);

  return (
    <section className="panel">
      <div className="panel-title">桌面歌词</div>

      <div className="switch-row">
        <span className="switch-label">显示桌面歌词</span>
        <button
          className={"switch" + (open ? " on" : "")}
          data-act="lyric-open"
          onClick={() => void window.aurora?.lyric.toggle().then(setOpen)}
        >
          <span className="switch-knob" />
        </button>
      </div>

      <div className="switch-row">
        <span className="switch-label">锁定（鼠标穿透）</span>
        <button
          className={"switch" + (locked ? " on" : "")}
          data-act="lyric-lock"
          onClick={() => void window.aurora?.lyric.setLocked(!locked).then(setLocked)}
        >
          <span className="switch-knob" />
        </button>
      </div>

      <div className="switch-row">
        <span className="switch-label">显示译文</span>
        <button
          className={"switch" + (value.lyricTranslation ? " on" : "")}
          onClick={() => void patch({ lyricTranslation: !value.lyricTranslation })}
        >
          <span className="switch-knob" />
        </button>
      </div>

      <div className="seg">
        {LYRIC_SIZES.map((size) => (
          <button
            key={size}
            className={"seg-btn" + (value.lyricSize === size ? " on" : "")}
            onClick={() => void patch({ lyricSize: size })}
          >
            {size}
          </button>
        ))}
      </div>
      <div className="panel-desc">锁定后鼠标穿透，不能拖动与调字号。</div>
    </section>
  );
}

/** 播放页：默认倍速、全局歌词偏移、均衡器。 */
export function PlaybackExtras() {
  const value = useSettings((s) => s.value);
  const patch = useSettings((s) => s.patch);
  const setRate = usePlayer((s) => s.setRate);

  return (
    <>
      <section className="panel">
        <div className="panel-title">播放细节</div>

        <div className="switch-row">
          <span className="switch-label">默认倍速</span>
        </div>
        <div className="seg">
          {RATES.map((rate) => (
            <button
              key={rate}
              className={"seg-btn" + (value.defaultRate === rate ? " on" : "")}
              onClick={() => {
                void patch({ defaultRate: rate });
                setRate(rate);
              }}
            >
              {rate}x
            </button>
          ))}
        </div>
        <div className="panel-desc">下次启动生效。</div>
      </section>

      <section className="panel">
        <div className="panel-title">歌词偏移</div>
        <label className="slider-row">
          <span className="slider-label">偏移</span>
          <input
            type="range"
            min={-5}
            max={5}
            step={0.1}
            value={value.lyricOffsetSec}
            onChange={(e) => void patch({ lyricOffsetSec: Number(e.target.value) })}
          />
          <span className="slider-value">
            {value.lyricOffsetSec > 0 ? "+" : ""}
            {value.lyricOffsetSec.toFixed(1)} 秒
          </span>
        </label>
        <div className="panel-desc">正值提前，负值延后。</div>
        <button className="ghost-btn" onClick={() => void patch({ lyricOffsetSec: 0 })}>
          复位
        </button>
      </section>

      <section className="panel">
        <div className="panel-title">均衡器</div>

        <div className="switch-row">
          <span className="switch-label">启用</span>
          <button
            className={"switch" + (value.eqEnabled ? " on" : "")}
            data-act="eq-enabled"
            onClick={() => void patch({ eqEnabled: !value.eqEnabled })}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="seg" style={{ flexWrap: "wrap" }}>
          {EQ_PRESETS.map((preset) => (
            <button
              key={preset.name}
              className={"seg-btn" + (value.eqPreset === preset.name ? " on" : "")}
              onClick={() => void patch({ eqGains: preset.gains, eqPreset: preset.name })}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

/** 关于页：开机自启与设置文件的导入导出。 */
export function StartSettings() {
  const [auto, setAuto] = useState<{ supported: boolean; openAtLogin: boolean } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    void window.aurora?.app?.autostart?.().then(setAuto);
  }, []);

  const exportSettings = async () => {
    const path = await window.aurora?.settings?.exportTo?.();
    setNote(path ? "已导出到 " + path : "");
  };

  const importSettings = async () => {
    const next = await window.aurora?.settings?.importFrom?.();
    if (!next) return;
    /* 主进程已经落盘，渲染层这份镜像要重新读一次，界面才会立刻变。 */
    await useSettings.getState().init();
    setNote("设置已导入。");
  };

  return (
    <>
      <section className="panel">
        <div className="panel-title">启动</div>

        <div className="switch-row">
          <span className="switch-label">开机时启动 Aurora</span>
          <button
            className={"switch" + (auto?.openAtLogin ? " on" : "")}
            disabled={!auto?.supported}
            onClick={() =>
              void window.aurora?.app?.autostart?.(!auto?.openAtLogin).then(setAuto)
            }
          >
            <span className="switch-knob" />
          </button>
        </div>
        {auto?.supported ? null : <div className="panel-desc">开发版不可用。</div>}
      </section>

      <section className="panel">
        <div className="panel-title">设置文件</div>
        <div className="panel-actions">
          <button className="btn ghost" onClick={() => void exportSettings()}>
            导出设置
          </button>
          <button className="btn ghost" onClick={() => void importSettings()}>
            导入设置
          </button>
        </div>
        <div className="panel-desc">仅含设置项，不含登录凭证与缓存。</div>
        {note ? <div className="panel-desc">{note}</div> : null}
      </section>
    </>
  );
}
