import { useCallback, useEffect, useState } from "react";
import { Icon } from "../ui/Icon";
import { ProviderLogos } from "../ui/ProviderLogo";
import { useSettings } from "../features/settings/store";
import { useView } from "../app/view";
import type {
  ProviderAccount,
  ProviderId,
  ProviderQrPoll,
  ProviderQrSession,
} from "../bridge/env";

/**
 * 有账号体系的四家在线平台。本机不走登录，B 站只做搜索与播放、不需要登录，
 * 所以这两家都不在这一页。
 */
const PLATFORMS: { id: ProviderId; label: string; accent: string }[] = [
  { id: "netease", label: "网易云", accent: "#e8493c" },
  { id: "qq", label: "QQ音乐", accent: "#31c27c" },
  { id: "kugou", label: "酷狗", accent: "#2ca2f9" },
  { id: "qishui", label: "汽水", accent: "#ff2c55" },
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
  const enabled = useSettings((s) => s.value.enabledProviders);
  const setView = useView((s) => s.setView);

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

  /* 二维码轮询：waiting/scanned 才继续问，停在别的状态就收手。 */
  useEffect(() => {
    if (!qr) return;
    if (qr.status !== "waiting" && qr.status !== "scanned") return;
    const api = window.aurora?.provider;
    if (!api) return;

    let alive = true;
    const timer = window.setInterval(async () => {
      const res = await api.call<ProviderQrPoll>(qr.provider, "qrPoll", [qr.key]);
      if (!alive) return;
      if (!res.ok) {
        setQr((cur) => (cur ? { ...cur, status: "failed", message: res.message } : cur));
        return;
      }
      const { status, message } = res.data;
      if (status === "confirmed") {
        setQr(null);
        setBusy(null);
        void readAll();
        return;
      }
      if (status === "expired") {
        setQr((cur) => (cur ? { ...cur, status: "expired", message: "二维码已过期" } : cur));
        return;
      }
      setQr((cur) =>
        cur
          ? { ...cur, status: status === "scanned" ? "scanned" : "waiting", message: message ?? "" }
          : cur,
      );
    }, QR_INTERVAL_MS);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [qr, readAll]);

  const startLogin = async (id: ProviderId) => {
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
    setQr({ provider: id, key: res.data.key, image: res.data.image, status: "waiting", message: "" });
  };

  const refreshQr = async () => {
    if (!qr) return;
    const id = qr.provider;
    setQr(null);
    await startLogin(id);
  };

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
                    ? "还没有启用"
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

            <div className={"acct-qr-body" + (qr.status === "expired" ? " is-dim" : "")}>
              <img src={qr.image} alt="登录二维码" width={172} height={172} />
              {qr.status === "expired" ? (
                <button className="acct-qr-refresh" onClick={() => void refreshQr()}>
                  刷新二维码
                </button>
              ) : null}
            </div>

            <div className="acct-qr-tip">
              {qr.status === "waiting"
                ? "使用手机应用扫码"
                : qr.status === "scanned"
                  ? "已扫码，请在手机上确认"
                  : qr.status === "expired"
                    ? "二维码已过期"
                    : qr.message || "登录失败，请刷新二维码重试"}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
