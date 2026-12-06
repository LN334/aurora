import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CommentItem, CommentPageWire, CommentWriteWire, ProviderInfo } from "../bridge/env";
import { candidatesOf } from "../features/library/candidates";
import type { Track } from "../features/library/model";
import { Icon } from "./Icon";

/** 一页二十条：与四家上游的分页步长一致。 */
const PAGE = 20;
/** 与上游一致的字数上限。 */
const MAX = 140;

/** 时间显示到「天」为止；更早的给具体日期，不编「很久以前」。 */
function since(sec: number | null): string {
  if (!sec) return "";
  const diff = Date.now() / 1000 - sec;
  if (diff < 60) return "刚刚";
  if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
  if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
  if (diff < 86400 * 30) return Math.floor(diff / 86400) + " 天前";
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function Avatar({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className="cmt-avatar cmt-avatar-empty">{name.slice(0, 1)}</span>;
  }
  return (
    <span className="cmt-avatar">
      <img src={src.replace(/^http:\/\//, "https://")} alt="" loading="lazy" onError={() => setFailed(true)} />
    </span>
  );
}

export function CommentPanel({ track, onClose }: { track: Track; onClose: () => void }) {
  const [info, setInfo] = useState<ProviderInfo | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const seq = useRef(0);
  /* 游标放 ref：它变化不该重建 load，否则 effect 会自己把自己重跑成死循环。 */
  const cursorRef = useRef("");
  const candidates = useMemo(() => candidatesOf(track), [track]);

  /* 找第一个带评论能力的候选平台；拿不到也就不必请求。 */
  useEffect(() => {
    let alive = true;
    void (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        if (alive) {
          setError("数据通道未就绪");
          setLoading(false);
        }
        return;
      }
      const caps = await api.caps();
      const found = caps.find(
        (c) => c.enabled && c.capabilities.includes("comments") && candidates.some((x) => x.provider === c.id),
      );
      if (!alive) return;
      if (!found) {
        setError("该平台暂不支持评论");
        setLoading(false);
        return;
      }
      setInfo(found);
    })();
    return () => {
      alive = false;
    };
  }, [candidates]);

  const load = useCallback(
    async (reset: boolean) => {
      const api = window.aurora?.provider;
      if (!api || !info) return;
      const target = candidates.find((c) => c.provider === info.id);
      if (!target) return;
      const mine = ++seq.current;
      if (reset) {
        setLoading(true);
        setError(null);
      }
      const res = await api.call<CommentPageWire>(info.id, "comments", [target.nativeId, reset ? "" : cursorRef.current, PAGE]);
      if (mine !== seq.current) return;
      if (!res.ok) {
        setError(res.message);
        setLoading(false);
        return;
      }
      const page = res.data;
      setComments((prev) => (reset ? page.comments : [...prev, ...page.comments]));
      setTotal(page.total);
      cursorRef.current = page.cursor;
      setHasMore(page.hasMore);
      setLoading(false);
    },
    [candidates, info],
  );

  useEffect(() => {
    if (!info) return;
    setComments([]);
    cursorRef.current = "";
    setHasMore(false);
    setTotal(null);
    void load(true);
  }, [info, load]);

  async function like(item: CommentItem) {
    const api = window.aurora?.provider;
    if (!api || !info) return;
    const target = candidates.find((c) => c.provider === info.id);
    if (!target) return;
    const next = !liked[item.id];
    setLiked((prev) => ({ ...prev, [item.id]: next }));
    const res = await api.call<CommentWriteWire>(info.id, "commentLike", [target.nativeId, item.id, next]);
    if (!res.ok) {
      setLiked((prev) => ({ ...prev, [item.id]: !next }));
    }
  }

  async function send() {
    const api = window.aurora?.provider;
    if (!api || !info || sending) return;
    const body = text.trim();
    if (!body) return;
    const target = candidates.find((c) => c.provider === info.id);
    if (!target) return;
    setSending(true);
    const res = await api.call<CommentWriteWire>(info.id, "commentSend", [target.nativeId, body]);
    setSending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setText("");
    await load(true);
  }

  const canSend = info?.capabilities.includes("commentSend") ?? false;
  const canLike = info?.capabilities.includes("commentLike") ?? false;

  return (
    <>
      <div className="cmt-backdrop" onClick={onClose} />
      <aside className="cmt-pop" aria-label="评论">
        <header className="cmt-head">
          <div className="cmt-title">
            评论
            <span className="cmt-count">{total === null ? "" : total + " 条"}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={15} />
          </button>
        </header>

        <div className="cmt-list">
          {loading && comments.length === 0 && <p className="cmt-hint">正在加载评论</p>}
          {!loading && error && <p className="cmt-hint">{error}</p>}
          {!loading && !error && comments.length === 0 && <p className="cmt-hint">暂无评论。</p>}
          {comments.map((item) => (
            <article className="cmt-row" key={item.id}>
              <Avatar src={item.avatar} name={item.author} />
              <div className="cmt-body">
                <div className="cmt-meta">
                  <span className="cmt-author">{item.author}</span>
                  <span className="cmt-time">{since(item.time)}</span>
                </div>
                <p className="cmt-text">{item.text}</p>
                <div className="cmt-tools">
                  {canLike ? (
                    <button
                      className={"cmt-like" + (liked[item.id] ? " on" : "")}
                      onClick={() => void like(item)}
                      aria-label="点赞"
                    >
                      <Icon name="heart" size={13} />
                      <span>{item.likes + (liked[item.id] ? 1 : 0)}</span>
                    </button>
                  ) : (
                    <span className="cmt-like static">
                      <Icon name="heart" size={13} />
                      <span>{item.likes}</span>
                    </span>
                  )}
                </div>
              </div>
            </article>
          ))}
          {hasMore && !loading && (
            <button className="cmt-more" onClick={() => void load(false)}>
              加载更多
            </button>
          )}
        </div>

        {canSend ? (
          <footer className="cmt-foot">
            <textarea
              className="cmt-input"
              placeholder="写下评论"
              maxLength={MAX}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button className="cmt-send" disabled={!text.trim() || sending} onClick={() => void send()}>
              发送
            </button>
          </footer>
        ) : (
          <footer className="cmt-foot">
            <p className="cmt-hint">该平台暂不支持发表评论。</p>
          </footer>
        )}
      </aside>
    </>
  );
}
