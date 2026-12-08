import { useMemo, useState } from "react";
import { useView, type DetailRef } from "../app/view";
import { fmtDuration, type SourceId, type Track } from "../features/library/model";
import { mergeTracks } from "../features/library/merge";
import { usePlayer } from "../features/player/store";
import { Cover } from "./Cover";
import { Icon } from "./Icon";
import { ProviderTags } from "./ProviderLogo";
import { TrackMenu } from "./TrackMenu";

export type TrackOpen = (ref: DetailRef) => void;

/** 列表行的来源做成小卡片：行的封面只有 34px，图标塞进去看不清。本机不占位。 */
function SourceTags({ sources }: { sources?: SourceId[] }) {
  const list = (sources ?? []).filter((s) => s !== "local");
  if (list.length === 0) return null;
  return (
    <span className="tr-src">
      <ProviderTags ids={list} />
    </span>
  );
}

export function TrackList({
  tracks,
  onPlay,
  onOpen,
  marksOf,
  hideSource = false,
}: {
  tracks: Track[];
  onPlay?: (t: Track) => void;
  /** 有它时，歌名 / 歌手名 / 专辑名都可点（没有 id 也能点，详情页自己去搜） */
  onOpen?: TrackOpen;
  /** 非空时用各家榜单名次替换专辑列 */
  marksOf?: (t: Track) => string | null;
  /** 表头已交代平台（专辑页、艺人页），行内就不再重复标一遍 */
  hideSource?: boolean;
}) {
  const likes = usePlayer((s) => s.likes);
  const like = usePlayer((s) => s.like);
  /* 不给外部传也能点：跳详情是列表的默认行为，页面不必逐个记得接线 */
  const openDetail = useView((s) => s.openDetail);
  const [menu, setMenu] = useState<{ x: number; y: number; track: Track } | null>(null);

  /* 同一首歌几家都有就并成一行：多出来的平台只是加一枚来源标记 */
  const rows = useMemo(() => mergeTracks(tracks), [tracks]);

  /* 点行即播，并把这一整张表设为队列——这样「下一首」才是往下走，而不是跳回 mock 池 */
  const playAt = (i: number) => {
    if (onPlay) onPlay(rows[i]);
    else usePlayer.getState().playQueue(rows, i);
  };

  const open = (ref: DetailRef) => (onOpen ?? openDetail)(ref);

  return (
    <div className={"tracks" + (hideSource ? " is-plain" : "")}>
      {rows.map((tk, row) => {
        const marks = marksOf ? (marksOf(tk) ?? "—") : null;
        const liked = likes.some((t) => t.id === tk.id);
        /* B 站的「歌手」是 UP 主，不是任何平台的歌手实体；按名字兜底只会搜到同名的别人。 */
        const artistLinked = tk.source !== "bilibili";
        return (
          <div
            className="track-row clickable"
            key={tk.id}
            onClick={() => playAt(row)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ x: event.clientX, y: event.clientY, track: tk });
            }}
          >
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
                {artistLinked ? (
                  <span className="tr-artists">
                    {(tk.artistRefs?.length
                      ? tk.artistRefs
                      : tk.artist.split(" / ").map((name, i) => ({ id: i === 0 ? (tk.artistId ?? null) : null, name }))
                    ).map((ar, i) => (
                      <span className="tr-artist-item" key={ar.name + i}>
                        {i > 0 ? <span className="tr-sep">/</span> : null}
                        <button
                          className="tr-artist tr-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            open({
                              kind: "artist",
                              id: ar.id ? tk.source + ":" + ar.id : undefined,
                              name: ar.name,
                              provider: tk.source,
                            });
                          }}
                        >
                          {ar.name}
                        </button>
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="tr-artist">{tk.artist}</span>
                )}
              </span>
            </span>

            {marks ? (
              <span className="tr-marks">{marks}</span>
            ) : tk.album ? (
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
            ) : (
              /* 没有专辑名的（B 站视频）留个占位，免得列宽塌掉 */
              <span className="tr-album" />
            )}

            {hideSource ? null : <SourceTags sources={tk.sources ?? [tk.source]} />}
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
      {menu && <TrackMenu track={menu.track} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}
