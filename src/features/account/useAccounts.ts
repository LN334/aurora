import { useCallback, useEffect, useState } from "react";
import type { ProviderAccount } from "../../bridge/env";

/** 能登录的四家。本机不是账号体系，不在此列。 */
export const ACCOUNT_PROVIDERS = ["netease", "qq", "kugou", "qishui"] as const;

export type AccountMap = Record<string, ProviderAccount | null>;

/**
 * 一次问四家「登录没有」。
 * null 表示这家还没接入（调用失败/方法不存在），而不是「未登录」——
 * 这两个在界面上必须分开说，否则用户会一直点一个永远登不上的按钮。
 */
export function useAccounts() {
  const [accounts, setAccounts] = useState<AccountMap>({});

  const readAll = useCallback(async () => {
    const api = window.aurora?.provider;
    if (!api) return;
    const next: AccountMap = {};
    await Promise.all(
      ACCOUNT_PROVIDERS.map(async (id) => {
        try {
          const res = await api.call<ProviderAccount>(id, "account", []);
          next[id] = res.ok ? res.data : null;
        } catch {
          next[id] = null;
        }
      }),
    );
    setAccounts({ ...next });
  }, []);

  useEffect(() => {
    void readAll();
  }, [readAll]);

  return { accounts, readAll };
}
