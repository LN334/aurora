import { useEffect, useRef, useState } from "react";
import { EQ_BANDS, EQ_MAX, EQ_MIN, EQ_PRESETS, type EqPreset } from "../features/player/eq";
import { useSettings } from "../features/settings/store";
import { Icon } from "../ui/Icon";
import { EqMeter } from "./EqMeter";

const MAX_DB = EQ_MAX;
const MIN_DB = EQ_MIN;
const RANGE = MAX_DB - MIN_DB;

/** 32 / 64 / 125 这类数字在窄列里必须缩写，否则一列三个字挤成两行。 */
function labelOf(freq: number): string {
  return freq >= 1000 ? `${freq / 1000}k` : String(freq);
}

function Band({
  freq,
  gain,
  disabled,
  onChange,
}: {
  freq: number;
  gain: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  const fromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    onChange(Math.round((MIN_DB + ratio * RANGE) * 2) / 2);
  };

  const percent = ((gain - MIN_DB) / RANGE) * 100;
  const zero = ((0 - MIN_DB) / RANGE) * 100;
  /* 从 0 dB 线向两侧长，像硬件推子，而不是一律从底往上填。 */
  const fillBottom = gain >= 0 ? zero : percent;
  const fillHeight = Math.abs(percent - zero);

  return (
    <div className="eq-band">
      <div
        className={"eq-track" + (disabled ? " is-off" : "")}
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${freq} 赫兹`}
        aria-valuemin={MIN_DB}
        aria-valuemax={MAX_DB}
        aria-valuenow={gain}
        onPointerDown={(event) => {
          if (disabled) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          fromClientY(event.clientY);
        }}
        onPointerMove={(event) => {
          if (disabled) return;
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          fromClientY(event.clientY);
        }}
        onDoubleClick={() => {
          if (!disabled) onChange(0);
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          const step = event.shiftKey ? 3 : 1;
          if (event.key === "ArrowUp") {
            event.preventDefault();
            onChange(Math.min(MAX_DB, gain + step));
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            onChange(Math.max(MIN_DB, gain - step));
          } else if (event.key === "Home") {
            event.preventDefault();
            onChange(MIN_DB);
          } else if (event.key === "End") {
            event.preventDefault();
            onChange(MAX_DB);
          } else if (event.key === "0") {
            event.preventDefault();
            onChange(0);
          }
        }}
      >
        <span className="eq-rail" />
        <span className="eq-zero" />
        <span className="eq-fill" style={{ bottom: `${fillBottom}%`, height: `${fillHeight}%` }} />
        <span className="eq-knob" style={{ bottom: `${percent}%` }} />
      </div>
      <span className="eq-value">
        {gain > 0 ? `+${gain}` : gain}
      </span>
      <span className="eq-freq">{labelOf(freq)}</span>
    </div>
  );
}

export function EqPanel({ onClose }: { onClose: () => void }) {
  const enabled = useSettings((s) => s.value.eqEnabled);
  const gains = useSettings((s) => s.value.eqGains);
  const preset = useSettings((s) => s.value.eqPreset);
  const patch = useSettings((s) => s.patch);
  const [closing, setClosing] = useState(false);

  /* 退场先播完再交给父组件卸载，否则面板是一下子消失的。 */
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, 160);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  const setGain = (index: number, value: number) => {
    const next = gains.slice();
    next[index] = value;
    void patch({ eqGains: next, eqPreset: "自定义" });
  };

  const usePreset = (item: EqPreset) => {
    /* 点预设就是「要听这条曲线」：关着就顺手打开，否则点了没声变化。 */
    void patch({ eqGains: item.gains, eqPreset: item.name, eqEnabled: true });
  };

  return (
    <>
      <div className="eq-backdrop" onClick={() => setClosing(true)} />
      <section className={"eq-pop" + (closing ? " is-closing" : "")} role="dialog" aria-label="均衡器">
        <header className="eq-head">
          <span className="eq-title">均衡器</span>
          <button className="eq-close" aria-label="关闭" data-act="eq-close" onClick={() => setClosing(true)}>
            <Icon name="close" size={15} />
          </button>
        </header>

        <div className="eq-toggle">
          <span>启用</span>
          <button
            className={"switch" + (enabled ? " on" : "")}
            role="switch"
            aria-checked={enabled}
            data-act="eq-switch"
            onClick={() => void patch({ eqEnabled: !enabled })}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="eq-presets">
          {EQ_PRESETS.map((item) => (
            <button
              key={item.name}
              className={"eq-preset" + (preset === item.name ? " on" : "")}
              onClick={() => usePreset(item)}
            >
              {item.name}
            </button>
          ))}
        </div>

        <EqMeter />

        <div className={"eq-bands" + (enabled ? "" : " is-off")}>
          {EQ_BANDS.map((freq, index) => (
            <Band
              key={freq}
              freq={freq}
              gain={gains[index] ?? 0}
              disabled={!enabled}
              onChange={(value) => setGain(index, value)}
            />
          ))}
        </div>

        <footer className="eq-foot">
          <span className="eq-hint">{enabled ? "双击推子归零" : "打开后才会作用到声音"}</span>
          <button
            className="ghost-btn"
            data-act="eq-reset"
            onClick={() => void patch({ eqGains: EQ_BANDS.map(() => 0), eqPreset: "平直" })}
          >
            恢复平直
          </button>
        </footer>
      </section>
    </>
  );
}
