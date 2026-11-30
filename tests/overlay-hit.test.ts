import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointInBox, pollHover, shouldTakeOver } from '../electron/pure/overlay-hit.ts'

/*
 * 桌面歌词的四条规则，用测试钉住：
 *  - 锁定时歌词文字也要穿透（鼠标落到桌面）；
 *  - 锁定时只有控制条那一块接管；
 *  - 控制条浮出来不改变穿透；
 *  - 控制条在两种锁定态下都跟着指针进出——解锁不再常驻。
 */

const origin = { x: 100, y: 50 }
const windowBox = { x: 0, y: 0, width: 980, height: 160 }
const words = { x: 200, y: 20, width: 600, height: 60 }
const toolbar = { x: 400, y: 100, width: 200, height: 40 }
/* 窗口左上角外面一点（屏幕上）。 */
const outside = { x: 60, y: 20 }

test('落在控制条里算命中', () => {
  assert.equal(pointInBox({ x: 600, y: 170 }, origin, toolbar), true)
})

test('落在歌词文字里不算控制条命中', () => {
  assert.equal(pointInBox({ x: 600, y: 170 }, origin, words), false)
})

test('留了 4px 余量：贴着边缘也算', () => {
  assert.equal(pointInBox({ x: 400 - 3 + 100, y: 100 - 3 + 50 }, origin, toolbar), true)
})

test('未锁定：整窗接管', () => {
  assert.equal(shouldTakeOver({ locked: false, hoverControls: true, pointerInToolbar: false }), true)
})

test('锁定 + 指针在歌词上：穿透（这是用户要的关键一条）', () => {
  assert.equal(shouldTakeOver({ locked: true, hoverControls: true, pointerInToolbar: false }), false)
})

test('锁定 + 指针在控制条上：接管，好让用户点得到', () => {
  assert.equal(shouldTakeOver({ locked: true, hoverControls: true, pointerInToolbar: true }), true)
})

test('锁定 + 关掉悬停开关：一律穿透', () => {
  assert.equal(shouldTakeOver({ locked: true, hoverControls: false, pointerInToolbar: true }), false)
})

/*
 * 轮询接线。
 *
 * 上一版主进程里 `if (!locked) return` 让整段判定在解锁后停摆，页面又把
 * `active` 写成 `!locked || hovering`，于是解锁之后控制条永远挂着——正是用户
 * 报的那个毛病。判定本身必须有入口，测试直接问「解锁、指针在窗口里，控制条该
 * 不该出来」，以及「移出窗口，该不该收」。
 */

test('锁定 + 指针在歌词上：控制条浮出来，但仍然穿透', () => {
  const result = pollHover({
    locked: true,
    hoverControls: true,
    point: { x: 500, y: 90 },
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.equal(result.hovering, true)
  assert.equal(result.pointerInToolbar, false)
  assert.equal(result.takeOver, false)
})

test('锁定 + 指针在控制条上：控制条在，且这一块接管鼠标', () => {
  const result = pollHover({
    locked: true,
    hoverControls: true,
    point: { x: 600, y: 170 },
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.deepEqual(result, { hovering: true, pointerInToolbar: true, takeOver: true })
})

test('锁定 + 关掉悬停接管：既不显示控制条也不接管', () => {
  const result = pollHover({
    locked: true,
    hoverControls: false,
    point: { x: 600, y: 170 },
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.deepEqual(result, { hovering: false, pointerInToolbar: false, takeOver: false })
})

test('锁定 + 指针离开窗口：控制条收起', () => {
  const result = pollHover({
    locked: true,
    hoverControls: true,
    point: outside,
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.deepEqual(result, { hovering: false, pointerInToolbar: false, takeOver: false })
})

test('解锁 + 指针在窗口里：控制条浮出来，整窗接管', () => {
  const result = pollHover({
    locked: false,
    hoverControls: true,
    point: { x: 600, y: 170 },
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.deepEqual(result, { hovering: true, pointerInToolbar: false, takeOver: true })
})

test('解锁 + 指针移出窗口：控制条收起（用户报的那条）', () => {
  const result = pollHover({
    locked: false,
    hoverControls: true,
    point: outside,
    origin,
    windowBox,
    hitArea: words,
    toolbarArea: toolbar
  })
  assert.deepEqual(result, { hovering: false, pointerInToolbar: false, takeOver: true })
})

test('解锁不理会悬停开关：窗口本身始终接管', () => {
  const result = pollHover({
    locked: false,
    hoverControls: false,
    point: { x: 600, y: 170 },
    origin,
    windowBox,
    hitArea: null,
    toolbarArea: null
  })
  assert.deepEqual(result, { hovering: true, pointerInToolbar: false, takeOver: true })
})
