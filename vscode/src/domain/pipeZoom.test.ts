// 倍率で変わる見せ方（D0110）：3 つの見せ方の境目・倍率の表示・帯や段へ寄るときの見せ方。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandView, centerView, zoomMode, zoomText } from './pipeView.ts';
import type { Rect } from './pipeModel.ts';

const AREA = { w: 900, h: 700 };
/** 面の中での四角の場所 */
const onScreen = (r: Rect, v: { x: number; y: number; z: number }): Rect => ({ x: r.x * v.z + v.x, y: r.y * v.z + v.y, w: r.w * v.z, h: r.h * v.z });

test('D0110-AC-01: 70% より小さければ俯瞰、70〜130% はふだん、130% より大きければ寄る。ちょうど 70% と 130% はふだん', () => {
  assert.deepEqual([0.3, 0.6, 0.69].map(zoomMode), ['far', 'far', 'far']);
  assert.deepEqual([0.7, 1, 1.3].map(zoomMode), ['mid', 'mid', 'mid']);
  assert.deepEqual([1.31, 1.5, 2].map(zoomMode), ['near', 'near', 'near']);
});

test('D0110-AC-02: 倍率の表示に見せ方の名前が付き、表示の数字と見せ方が食い違わない', () => {
  assert.equal(zoomText(0.6), '60%・俯瞰');
  assert.equal(zoomText(1), '100%・ふだん');
  assert.equal(zoomText(1.5), '150%・寄る');
  // ホイールでは半端な倍率になる。「70%・俯瞰」「130%・寄る」とは出さない
  for (const z of [0.6951, 0.6999, 0.7001, 1.2999, 1.3001, 1.3049]) assert.match(zoomText(z), /^(70|130)%・ふだん$/, `${z}`);
});

test('D0110-AC-09: 帯に寄るときは、帯がまるごと入る大きさ（70% 以上、100% 以下）で見せる', () => {
  for (const r of [{ x: 40, y: 300, w: 300, h: 260 }, { x: 900, y: 500, w: 800, h: 860 }, { x: 0, y: 0, w: 1100, h: 200 }]) {
    const v = bandView(r, AREA), s = onScreen(r, v);
    assert.ok(v.z >= 0.7 && v.z <= 1, `${v.z}`);
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= AREA.w && s.y + s.h <= AREA.h, `${JSON.stringify(s)} が面に入る`);
  }
  assert.equal(bandView({ x: 40, y: 300, w: 300, h: 260 }, AREA).z, 1, '小さい帯でも、100% より大きくしない');
});

test('D0110-AC-09: 70% でも入らない帯は、100% で、帯の上の端を出す', () => {
  const r = { x: 600, y: 400, w: 400, h: 3000 }, v = bandView(r, AREA), s = onScreen(r, v);
  assert.equal(v.z, 1);
  assert.ok(s.y >= 0 && s.y < 60, `上の端が見える（${s.y}）`);
  assert.ok(s.x >= 0 && s.x + s.w <= AREA.w, '横は入る');
  const wide = { x: 600, y: 400, w: 3000, h: 400 }, sw = onScreen(wide, bandView(wide, AREA));
  assert.ok(sw.x >= 0 && sw.x < 60, '横に入りきらないときは、左の端から');
});

test('D0110-AC-10: 段に寄ると、100% で、その段が面の真ん中に来る', () => {
  const r = { x: 700, y: 900, w: 220, h: 64 }, v = centerView(r, AREA), s = onScreen(r, v);
  assert.equal(v.z, 1);
  assert.equal(s.x + s.w / 2, AREA.w / 2);
  assert.equal(s.y + s.h / 2, AREA.h / 2);
});
