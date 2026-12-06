import { useMemo } from "react";
import { useView, type DetailRef } from "../app/view";
import { SOURCE_COLOR, SOURCE_LABEL, fmtDuration, type SourceId, type Track } from "../features/library/model";
import { mergeTracks } from "../features/library/merge";
import { usePlayer } from "../features/player/store";
import { Cover } from "./Cover";
import { Icon } from "./Icon";

export type TrackOpen = (ref: DetailRef) => void;

/** 一行里的小来源标记：色点 + 平台名，多平台时就并排几枚。 */
function SourceTags({ sources }: { sources?: SourceId[] }) {
  const list = sources && sources.length > 0 ? sources : ([] as SourceId[]);
  if (list.length === 0) return null;
  return (
    <span className="tr-src">
      {list.map((s) => (
        <span className="src-tag" key={s} title={SOURCE_LABEL[s]}>
          <span className="src-dot" style={{ background: SOURCE_COLOR[s] }} />
          {SOURCE_LABEL[s]}
        </span>
      ))}
    </span>
  );
}

export function TrackList({
  tracks,
  onPlay,
  onOpen,
  marksOf,
}: {
  tracks: Track[];
  onPlay?: (t: Track) => void;
  /** 有它时，歌名 / 歌手名 / 专辑名都可点（没有 id 也能点，详情页自己去搜） */
  onOpen?: TrackOpen;
  /** 非空时用各家榜单名次替换专辑列 */
  marksOf?: (t: Track) => string | null;
}) {
  const likes = usePlayer((s) => s.likes);
  const like = usePlayer((s) => s.like);
  /* 不给外部传也能点：跳详情是列表的默认行为，页面不必逐个记得接线 */
  const openDetail = useView((s) => s.openDetail);

  /* 同一首歌几家都有就并成一行：多出来的平台只是加一枚来源标记 */
  const rows = useMemo(() => mergeTracks(tracks), [tracks]);

  /* 点行即播，并把这一整张表设为队列——这样「下一首」才是往下走，而不是跳回 mock 池 */
  const playAt = (i: number) => {
    if (onPlay) onPlay(rows[i]);
    else usePlayer.getState().playQueue(rows, i);
  };

  const open = (ref: DetailRef) => (onOpen ?? openDetail)(ref);

  return (
    <div className="tracks">
      {rows.map((tk, row) => {
        const marks = marksOf ? (marksOf(tk) ?? "—") : null;
        const liked = likes.some((t) => t.id === tk.id);
        return (
          <div className="track-row clickable" key={tk.id} onClick={() => playAt(row)}>
            <span className="tr-main">
              <Cover seed={tk.title} src={tk.cover} size={34} radius={7} />
              <span className="tr-text">
                <button
                  className="tr-title tr-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    open({ kind: "track", id: tk.id, name: tk.title, provider: tk.source, track: tk });
                  }}
                >
                  {tk.title}
                </button>
                <button
                  className="tr-artist tr-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    open({
                      kind: "artist",
                      id: tk.artistId ? tk.source + ":" + tk.artistId : undefined,
                      name: tk.artist.split(" / ")[0],
                      provider: tk.source,
                    });
                  }}
                >
                  {tk.artist}
                </button>
              </span>
            </span>

            {marks ? (
              <span className="tr-marks">{marks}</span>
            ) : (
              <button
                className="tr-album tr-link"
                onClick={(e) => {
                  e.stopPropagation();
                  open({
                    kind: "album",
                    id: tk.albumId ? tk.source + ":" + tk.albumId : undefined,
                    name: tk.album,
                    provider: tk.source,
                  });
                }}
              >
                {tk.album}
              </button>
            )}

            <SourceTags sources={tk.sources ?? [tk.source]} />
            <span className="tr-dur num">{fmtDuration(tk.duration)}</span>
            <button
              className={"icon-btn tr-like" + (liked ? " on" : "")}
              aria-label="喜欢"
              onClick={(e) => {
                e.stopPropagation();
                like(tk);
              }}
            >
              <Icon name="heart" size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
