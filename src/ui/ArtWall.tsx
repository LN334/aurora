import { Cover } from "./Cover";
import { SOURCE_COLOR, type SourceId } from "../features/library/model";

export type WallItem = {
  id: string;
  name: string;
  sub: string;
  cover?: string | null;
  /** 收藏这类「同一张在几家都有」的条目：一行小色点说明来源。 */
  sources?: SourceId[];
  onOpen?: () => void;
};

export function ArtWall({ items, bare }: { items: WallItem[]; bare?: boolean }) {
  const grid = (
    <div className="art-grid">
      {items.map((it) => (
        <button className="art-card" key={it.id} onClick={it.onOpen}>
          <Cover seed={it.name} src={it.cover} size={168} radius={10} />
          <span className="art-title">{it.name}</span>
          <span className="art-sub">
            {it.sub}
            {it.sources && it.sources.length > 0 && (
              <span className="art-src">
                {it.sources.map((s) => (
                  <i key={s} className="art-dot" style={{ background: SOURCE_COLOR[s] }} />
                ))}
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
  return bare ? grid : <div className="page">{grid}</div>;
}
