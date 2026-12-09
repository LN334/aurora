import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { ProviderLogos } from "../ui/ProviderLogo";
import { useSettings } from "../features/settings/store";
import { useView } from "../app/view";
import type {
  ProviderAccount,
  ProviderId,
  ProviderQrPoll,
  ProviderQrSession,
  ProviderResult,
} from "../bridge/env";

/**
 * 有账号体系的五家在线平台。本机不走登录。
 *
 * B 站也在这页：游客就能搜能播，但登录后取流会带 `SESSDATA`（大会员才给
 * 320k/无损），收藏夹也才读得到。
 *
 * app 是「拿哪个 App 扫」：码都对，扫不出来多半是扫错地方了。
 */
const PLATFORMS: { id: ProviderId; label: string; accent: string; app: string }[] = [
  { id: "netease", label: "网易云", accent: "#e8493c", app: "网易云音乐" },
  { id: "qq", label: "QQ音乐", accent: "#31c27c", app: "QQ音乐" },
  { id: "kugou", label: "酷狗", accent: "#2ca2f9", app: "酷狗音乐" },
  { id: "qishui", label: "汽水", accent: "#ff2c55", app: "抖音" },
  { id: "bilibili", label: "B站", accent: "#fb7299", app: "哔哩哔哩" },
];

type Accounts = Partial<Record<ProviderId, ProviderAccount | null>>;

type Qr = {
  provider: ProviderId;
  key: string;
  image: string;
  status: "waiting" | "scanned" | "expired" | "failed";
  message: string;
};

const QR_INTERVAL_MS = 1500;
/** 码过期或第一次失败后，等几秒自动换一张。 */
const QR_RETRY_SECONDS = 3;
/** 失败态自动重试几次就收手，免得一直打上游。能取到码时计数会清零。 */
const QR_AUTO_RETRIES = 1;

/**
 * 账号页。
 *
 * 每家一张卡，状态只有三种：已登录、未登录、这家还没接。按钮跟着状态走——
 * 「未接入」的卡不画登录按钮，点了没反应比没有按钮更糟。
 */
export function AccountPage() {
  const [accounts, setAccounts] = useState<Accounts>({});
  const [busy, setBusy] = useState<ProviderId | null>(null);
  const [qr, setQr] = useState<Qr | null>(null);
  const [error, setError] = useState("");
  const [retryLeft, setRetryLeft] = useState(0);
  const autoRetries = useRef(0);
  const qrRef = useRef<Qr | null>(null);
  const enabled = useSettings((s) => s.value.enabledProviders);
  const setView = useView((s) => s.setView);

  qrRef.current = qr;

  const readAll = useCallback(async () => {
    const api = window.aurora?.provider;
    if (!api) return;
    const next: Accounts = {};
    for (const p of PLATFORMS) {
      const res = await api.call<ProviderAccount>(p.id, "account");
      // unsupported 的意思是这家没有账号这回事，界面上显示「未接入」。
      next[p.id] = res.ok ? res.data : null;
    }
    setAccounts(next);
  }, []);

  useEffect(() => {
    void readAll();
  }, [readAll]);

  const startLogin = useCallback(async (id: ProviderId) => {
    const api = window.aurora?.provider;
    if (!api) return;
    setError("");
    setBusy(id);
    const res = await api.call<ProviderQrSession>(id, "qrStart");
    if (!res.ok) {
      setBusy(null);
      setError(res.message);
      return;
    }
    /* 回「成功」却没带图：画出来只是一张点不亮的破图，不如直接说拿不到。 */
    if (!res.data.image) {
      setBusy(null);
      setError("没取到二维码，稍后再试");
      return;
    }
    setRetryLeft(0);
    setQr({
      provider: id,
      key: res.data.key,
      image: res.data.image,
      status: "waiting",
      message: "",
    });
  }, []);

  const refreshQr = useCallback(async () => {
    const cur = qrRef.current;
    if (!cur) return;
    const id = cur.provider;
    setQr(null);
    await startLogin(id);
  }, [startLogin]);

  /* 二维码轮询：waiting/scanned 才继续问，停在别的状态就收手。 */
  useEffect(() => {
    if (!qr) return;
    if (qr.status !== "waiting" && qr.status !== "scanned") return;
    const api = window.aurora?.provider;
    if (!api) return;

    const key = qr.key;
    let alive = true;
    const timer = window.setInterval(async () => {
      let res: ProviderResult<ProviderQrPoll>;
      try {
        res = await api.call<ProviderQrPoll>(qr.provider, "qrPoll", [key]);
      } catch (err) {
        // 桥本身炸了也要有个交代，不能静默停在死码上。
        const message = err instanceof Error ? err.message : String(err);
        if (alive) setQr((cur) => (cur && cur.key === key ? { ...cur, status: "failed", message } : cur));
        return;
      }
      if (!alive) return;
      if (!res.ok) {
        setQr((cur) => (cur && cur.key === key ? { ...cur, status: "failed", message: res.message } : cur));
        return;
      }
      const { status, message } = res.data;
      if (status === "confirmed") {
        setQr(null);
        setBusy(null);
        void readAll();
        return;
      }
      setQr((cur) => {
        if (!cur || cur.key !== key) return cur;
        // 上游说这码已经没用了，就别再装成「等待中」——用户会对着死码一直扫。
        if (status === "failed") {
          return { ...cur, status: "failed", message: message || "登录失败" };
        }
        if (status === "expired") {
          return { ...cur, status: "expired", message: message || "二维码已过期" };
        }
        // 真扫到码了就说明链路是通的，失败重试的配额可以还回去。
        if (status === "scanned") autoRetries.current = 0;
        return { ...cur, status: status === "scanned" ? "scanned" : "waiting", message: message ?? "" };
      });
    }, QR_INTERVAL_MS);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [qr, readAll]);

  /* 死码不等人：过期就自动换，失败自动试一次，之后留按钮。 */
  useEffect(() => {
    if (!qr) {
      setRetryLeft(0);
      return;
    }
    const dead = qr.status === "expired" || qr.status === "failed";
    if (!dead) {
      setRetryLeft(0);
      return;
    }
    if (qr.status === "failed") {
      if (autoRetries.current >= QR_AUTO_RETRIES) {
        setRetryLeft(0);
        return;
      }
      autoRetries.current += 1;
    }
    setRetryLeft(QR_RETRY_SECONDS);
    const tick = window.setInterval(() => {
      setRetryLeft((n) => (n <= 1 ? 0 : n - 1));
    }, 1000);
    const fire = window.setTimeout(() => void refreshQr(), QR_RETRY_SECONDS * 1000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(fire);
    };
  }, [qr, refreshQr]);

  const logout = async (id: ProviderId) => {
    const api = window.aurora?.provider;
    if (!api) return;
    setBusy(id);
    const res = await api.call<boolean>(id, "logout");
    setBusy(null);
    if (!res.ok || !res.data) {
      setError(res.ok ? "退出登录失败，请稍后重试" : res.message);
      return;
    }
    void readAll();
  };

  const closeQr = () => {
    setQr(null);
    setBusy(null);
  };

  const loggedIn = PLATFORMS.filter((p) => accounts[p.id]?.loggedIn).length;
  const meta = qr ? PLATFORMS.find((p) => p.id === qr.provider) : null;
  const dead = qr ? qr.status === "expired" || qr.status === "failed" : false;
  const failText = qr?.message || "登录失败";
  const tip = !qr
    ? ""
    : qr.status === "waiting"
      ? `用 ${meta?.app ?? "手机应用"} 扫一扫`
      : qr.status === "scanned"
        ? "已扫码，请在手机上确认"
        : qr.status === "expired"
          ? retryLeft > 0
            ? `二维码已过期，${retryLeft} 秒后自动换一张`
            : "二维码已过期，点上面的按钮换一张"
          : retryLeft > 0
            ? `${failText}，${retryLeft} 秒后自动重试`
            : `${failText}，点上面的按钮重试`;

  return (
    <div className="page acct-page">
      <div className="acct-head">
        <h1 className="page-title">账号</h1>
        <span className="acct-count">{loggedIn} / {PLATFORMS.length} 已登录</span>
      </div>

      {error ? <p className="acct-error">{error}</p> : null}

      <div className="acct-list">
        {PLATFORMS.map((p) => {
          const acc = accounts[p.id];
          const off = !enabled.includes(p.id);
          const state = off
            ? "off"
            : acc === undefined
              ? "loading"
              : acc === null
                ? "unsupported"
                : acc.loggedIn
                  ? "in"
                  : "out";
          return (
            <div className="acct-card" key={p.id}>
              <span className="acct-avatar">
                {acc?.avatar ? (
                  <img src={acc.avatar} alt="" />
                ) : (
                  <span className="acct-avatar-fallback" style={{ background: p.accent }}>
                    {p.label.slice(0, 1)}
                  </span>
                )}
              </span>

              <span className="acct-main">
                <span className="acct-name">
                  {p.label}
                  {acc?.vip ? <em className="acct-vip">VIP</em> : null}
                  {acc?.level ? <em className="acct-lv">Lv.{acc.level}</em> : null}
                </span>
                <span className="acct-sub">
                  {state === "off"
                    ? "未启用"
                    : state === "loading"
                      ? "读取中…"
                      : state === "unsupported"
                        ? "尚未接入"
                        : state === "in"
                          ? acc?.nickname ?? "已登录"
                          : "未登录"}
                </span>
              </span>

              {state === "off" ? (
                <button className="btn ghost" onClick={() => setView("settings")}>
                  去启用
                </button>
              ) : state === "in" ? (
                <button className="btn ghost" disabled={busy === p.id} onClick={() => void logout(p.id)}>
                  退出登录
                </button>
              ) : state === "out" ? (
                <button
                  className="btn"
                  data-login={p.id}
                  disabled={busy === p.id}
                  onClick={() => void startLogin(p.id)}
                >
                  扫码登录
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {qr && meta ? (
        <>
          <div className="acct-scrim" onClick={closeQr} />
          <div className="acct-qr" role="dialog" aria-label={meta.label + " 扫码登录"}>
            <div className="acct-qr-head">
              <ProviderLogos ids={[meta.id]} size={13} />
              <span>{meta.label} 扫码登录</span>
              <button className="icon-btn acct-qr-close" aria-label="关闭" onClick={closeQr}>
                <Icon name="close" size={14} />
              </button>
            </div>

            <div className={"acct-qr-body" + (dead ? " is-dim" : "")}>
              <img key={qr.key} src={qr.image} alt="登录二维码" />
              {dead ? (
                <button
                  className="acct-qr-refresh"
                  onClick={() => {
                    // 用户手动点，就再给自动重试一次机会。
                    autoRetries.current = 0;
                    void refreshQr();
                  }}
                >
                  {qr.status === "expired" ? "换一张" : "重新获取"}
                </button>
              ) : null}
            </div>

            <div className={"acct-qr-tip" + (dead ? " is-warn" : "")}>{tip}</div>
          </div>
        </>
      ) : null}
    </div>
  );
}
