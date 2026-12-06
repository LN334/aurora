/**
 * When a failed Netease handshake is worth retrying.
 *
 * Extracted from the client so the decision can be tested without the upstream
 * package, the filesystem or the network - and because it is the fix for a
 * reported bug: one transient `ECONNRESET` used to be latched behind a
 * sixty-second cooldown, so the next several play attempts returned the stale
 * failure without contacting upstream at all. The same call succeeded seconds
 * later when retried by hand, which means a blip was being shown to the user as a
 * persistent outage.
 *
 * Zero imports: `electron/pure/` is loaded in bare Node for tests, so it must not
 * pull in anything that requires Electron.
 */

/**
 * 握手每一步内部的重试节奏。
 *
 * 外层的 HANDSHAKE_BACKOFF_MS 管「整段握手失败后要不要重来」，这里管「取 sk 或
 * 匿名注册这一下被重置了要不要立刻再发一次」。分开是必要的：一次握手要连两次
 * 上游，按每一步三成失败率算，整段重来的成功率只有三成出头——实测就是这样，
 * 三次整段重试全撞在 ECONNRESET 上，用户看到的是「啥都播不了」。
 */
export const STEP_BACKOFF_MS = [200, 500, 900, 1400]

interface RetryOptions {
  /** 每次失败后等多久；长度即重试次数。 */
  backoff?: readonly number[]
  /** 这个错误值不值得重发。 */
  shouldRetry: (error: unknown) => boolean
  /** 测试里替换成立即返回，线上就是睡一会儿。 */
  sleep?: (ms: number) => Promise<void>
}

/**
 * 把一个可能被连接重置的调用再试几次。
 *
 * 只对「重发一次可能给出不同答案」的错误生效（由调用方判定）；已经落定的答案
 * （要会员、已下架）走原样抛出，不会因为多试几次就变成能播。
 */
export async function retryTransient<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const backoff = options.backoff ?? STEP_BACKOFF_MS
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      if (attempt >= backoff.length || !options.shouldRetry(error)) throw error
      await sleep(backoff[attempt])
    }
  }
}

/** Failures the client can report from a handshake attempt. */
 type HandshakeFailure =
  | 'login-required'
  | 'vip-required'
  | 'region-limited'
  | 'taken-down'
  | 'trial-only'
  | 'rate-limited'
  | 'network'
  | 'service-unavailable'
  | 'unknown'
  | null

/**
 * Whether repeating the handshake could plausibly produce a different answer.
 *
 * An allow-list on purpose: a reason added later is treated as permanent until
 * someone decides otherwise, which fails safe. Retrying a settled answer would be
 * pointless - no amount of repetition turns "you need a membership" into a
 * playable track - while *not* retrying a transient one is what produced the bug
 * this exists to prevent.
 */
export function isTransientHandshakeFailure(reason: HandshakeFailure): boolean {
  return reason === 'network' || reason === 'rate-limited' || reason === 'service-unavailable'
}

/**
 * Backoff between retries, in milliseconds. Its length is also the number of
 * retries, so the two cannot drift apart.
 *
 * Short: these cover a connection reset or a momentary DNS failure, not an outage.
 * Five attempts inside about four seconds: with the step-level retries in the
 * client this is a backstop, and a handshake that survives all five is reported
 * as failed so the caller's longer cooldown can take over.
 */
export const HANDSHAKE_BACKOFF_MS = [300, 700, 1200, 2000]

/** How long a settled failure is trusted before another attempt is allowed. */
export const HANDSHAKE_COOLDOWN_MS = 60_000
