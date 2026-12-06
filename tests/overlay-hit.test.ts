import assert from "node:assert/strict";
import { test } from "node:test";
import { pointInBox, pollHover } from "../electron/pure/overlay-hit.ts";

const origin = { x: 100, y: 200 };
const windowBox = { x: 0, y: 0, width: 760, height: 132 };
const hitArea = { x: 20, y: 10, width: 720, height: 52 };
const toolbarArea = { x: 260, y: 68, width: 240, height: 34 };

const at = (x: number, y: number) => ({
  locked: false,
  hoverControls: true,
  point: { x: origin.x + x, y: origin.y + y },
  origin,
  windowBox,
  hitArea,
  toolbarArea,
});

test("解锁时整窗接管鼠标，指针在透明边距里也算悬停", () => {
  const r = pollHover(at(756, 130));
  assert.equal(r.takeOver, true);
  assert.equal(r.hovering, true);
});

test("解锁时指针在窗口外不悬停，但窗口仍接收鼠标（可拖动）", () => {
  const r = pollHover(at(900, 400));
  assert.equal(r.hovering, false);
  assert.equal(r.takeOver, true);
});

test("锁定且关闭悬停接管时，连歌词文字上也穿透", () => {
  const r = pollHover({ ...at(300, 30), locked: true, hoverControls: false });
  assert.equal(r.hovering, false);
  assert.equal(r.takeOver, false);
});

test("锁定且开着悬停接管时，歌词上只浮控制条、不吃鼠标", () => {
  const r = pollHover({ ...at(300, 30), locked: true });
  assert.equal(r.hovering, true);
  assert.equal(r.pointerInToolbar, false);
  assert.equal(r.takeOver, false);
});

test("锁定且开着悬停接管时，指针落到控制条上才接管", () => {
  const r = pollHover({ ...at(300, 80), locked: true });
  assert.equal(r.pointerInToolbar, true);
  assert.equal(r.takeOver, true);
});

test("控制条是圆角小矩形，差两像素也算命中", () => {
  const r = pollHover({ ...at(300, 100), locked: true });
  assert.equal(r.pointerInToolbar, true);
});

test("缺盒子时不命中，不抛错", () => {
  assert.equal(pointInBox({ x: 0, y: 0 }, origin, null), false);
  const r = pollHover({ ...at(300, 80), locked: true, hitArea: null, toolbarArea: null });
  assert.equal(r.takeOver, false);
});
