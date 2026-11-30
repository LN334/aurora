import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyStreamFailure, describeFailure } from '../electron/kugou/reasons.ts'

/*
 * 酷狗取流失败的那几类答案。
 *
 * 线上实测的两种回答：
 *   * 免费曲 `{status:1, priv_status:1, url:'http://fsandroid...'}` —— 有地址，不经过这里。
 *   * 付费曲 `{status:2, priv_status:0, fail_process:['pkg','buy']}` —— 没地址，
 *     而且上游明说了原因。以前这一种落到 'unknown'，界面显示「没有给出可播放的
 *     地址」，用户只会反复重试。
 * 未登录的 20028 与登录后的 20028 含义不同，这个区别也钉在这里。
 */

test('a thrown call is the transport talking, not the track', () => {
  assert.equal(classifyStreamFailure({ error: new Error('ECONNRESET') }), 'network')
  assert.equal(classifyStreamFailure({ error: { code: 'ETIMEDOUT' } }), 'network')
})

test('20028 means log in when signed out and temporarily broken when signed in', () => {
  assert.equal(classifyStreamFailure({ errcode: 20028, loggedIn: false }), 'login-required')
  assert.equal(classifyStreamFailure({ errcode: 20028, loggedIn: true }), 'service-unavailable')
})

test('a purchase block is a paid restriction, not an unknown failure', () => {
  assert.equal(classifyStreamFailure({ needsPurchase: true, loggedIn: true }), 'vip-required')
  // 上游同时给了 20028 还是要按「接口暂时不可用」说：先解决验证，再谈钱。
  assert.equal(
    classifyStreamFailure({ needsPurchase: true, errcode: 20028, loggedIn: true }),
    'service-unavailable'
  )
})

test('no url and no known code still says unknown, not a made-up reason', () => {
  assert.equal(classifyStreamFailure({ status: 0, loggedIn: true }), 'unknown')
})

test('the fallback copy names the paywall', () => {
  assert.equal(describeFailure('vip-required'), '这首歌需要酷狗会员')
  assert.equal(describeFailure('unknown'), '酷狗没有给出可播放的地址')
})
