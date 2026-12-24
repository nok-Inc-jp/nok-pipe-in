// 時系列の確認待ちの字の置き場所（D0090・AC-06〜08）：view/ganttPlace.ts の純粋な関数 placeWaitText と、境目の定数。
// 帯の位置は割合（%）。右端が 85% を超える待ちで、同じ行の左に字の範囲へかかる実行の帯があるときだけ、字を行の下（below）へ出す。
// D0108 で、待ちの帯の幅を見る条件（5% 未満）をなくし、字の長さの目安を実測に合わせて 18% → 27%・32% → 55% に広げた。
// 空の形（placeWaitText は例外を投げる）を置いてあるので、置き場所を返すテストは「まだ実装していません」で赤になる。
// 定数のテストは今の作りのままで通る（境目を固定する守り）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIDE_LIMIT, WAIT_TEXT_LONG, WAIT_TEXT_SHORT, placeWaitText } from './ganttPlace.ts';
import type { PlaceBar } from './ganttPlace.ts';

const bar = (left: number, end: number): PlaceBar => ({ left, end, width: Math.round((end - left) * 1000) / 1000 });
/** 再現の待ちの帯：長さ 0（幅は下限の 0.3%）で右端 100% */
const ZERO_WAIT: PlaceBar = { left: 100, end: 100, width: 0.3 };

// ---- 境目の定数（今の作りで通る） ----

test('D0108-AC-06: 境目の定数：右に出す限りは 85%（今の規則のまま）・字の長さの目安は短い 27%・長い 55%（幅 500px のパネルで測った 26.9%・52.3% が入る）', () => {
  assert.equal(SIDE_LIMIT, 85);
  assert.equal(WAIT_TEXT_SHORT, 27);
  assert.equal(WAIT_TEXT_LONG, 55);
});

// ---- AC-06：実行の帯の上に乗らない置き場所 ----

test('D0090-AC-06: 再現の値（待ちの帯 幅 0.3%・右端 100%・左の実行の帯 幅 100%）：印つきの字は below', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 100), long: true }), 'below');
});

test('D0090-AC-06: 再現の値：印のない短い字（確認待ち m:ss だけ）でも below', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 100), long: false }), 'below');
});

test('D0090-AC-06: 長さ 0 の待ちが右端より少し内側（左 99.7%・右端 100%・幅 0.3%）で、実行の帯がその手前まで続くときも below', () => {
  assert.equal(placeWaitText({ wait: { left: 99.7, end: 100, width: 0.3 }, run: bar(0, 99.7), long: true }), 'below');
});

test('D0090-AC-06: 待ちの帯が字より狭く（幅 4.99%）、左の実行の帯が字の範囲にかかるときは below', () => {
  assert.equal(placeWaitText({ wait: { left: 95.01, end: 100, width: 4.99 }, run: bar(0, 95.01), long: true }), 'below');
});

// ---- AC-07：今と同じ置き場所を返す（守る） ----

test('D0090-AC-07: 右端が 85% 以下の待ちは、今のまま right（右端ちょうど 85% を含む）', () => {
  assert.equal(placeWaitText({ wait: bar(40, 60), run: bar(0, 35), long: true }), 'right');
  assert.equal(placeWaitText({ wait: bar(70, 85), run: bar(0, 65), long: true }), 'right');
});

test('D0090-AC-07: 右端が 85% 以下なら、幅が狭くても（長さ 0 に近い待ち）right。実行の帯が左に広くても変えない', () => {
  assert.equal(placeWaitText({ wait: { left: 40, end: 40, width: 0.3 }, run: bar(0, 40), long: true }), 'right');
});

test('D0108-AC-04: 右端が 85% を超える待ちは、帯の幅によらず、左の実行の帯が字の範囲にかかれば below（幅 5%・6%・10%・16%・35%）', () => {
  assert.equal(placeWaitText({ wait: bar(95, 100), run: bar(0, 95), long: true }), 'below', '幅ちょうど 5%');
  assert.equal(placeWaitText({ wait: bar(90, 96), run: bar(0, 85), long: true }), 'below');
  assert.equal(placeWaitText({ wait: bar(90, 100), run: bar(0, 85), long: true }), 'below');
  assert.equal(placeWaitText({ wait: bar(70, 86), run: bar(0, 65), long: true }), 'below');
  assert.equal(placeWaitText({ wait: bar(60, 95), run: bar(0, 50), long: false }), 'below', '待ち中でない短い字でも、すき間 10% には入らない');
});

test('D0108-AC-04: 確認待ちの見本の値（実行 25.714〜53.143%・待ち 77.143〜100%）：すき間 24% に、印つきの長い字は入らないので below。短い字も below', () => {
  assert.equal(placeWaitText({ wait: bar(77.143, 100), run: bar(25.714, 53.143), long: true }), 'below');
  assert.equal(placeWaitText({ wait: bar(77.143, 100), run: bar(25.714, 53.143), long: false }), 'below');
});

test('D0108-AC-05: 右端が 85% を超える広い待ちでも、実行の帯が字の範囲の手前で終わるなら、今までどおり left', () => {
  assert.equal(placeWaitText({ wait: bar(80, 100), run: bar(0, 25), long: true }), 'left', 'すき間 55% ちょうどは入る');
  assert.equal(placeWaitText({ wait: bar(60, 95), run: bar(0, 30), long: false }), 'left');
});

test('D0090-AC-07: 狭い待ちでも、左の実行の帯が字の範囲の外（短い 27%・長い 55% より手前で終わる）なら left', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 40), long: true }), 'left');
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 40), long: false }), 'left');
});

test('D0090-AC-07: 狭い待ちでも、同じ行に実行の帯が無い（null）なら left', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: null, long: true }), 'left');
});

test('D0090-AC-07: 狭い待ちでも、実行の帯が待ちの帯の右にある（run.left が待ちの左端以上）なら、左は空いているので left', () => {
  assert.equal(placeWaitText({ wait: { left: 90, end: 90.3, width: 0.3 }, run: bar(90, 100), long: true }), 'left');
});

// ---- 字の長さで分ける（境目の数は D0108 で替えた） ----

test('D0108-AC-06: 実行の帯の右端が待ちの左端の手前 27% と 55% の間（60%）：印つきの長い字は below、印のない短い字は left', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 60), long: true }), 'below');
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 60), long: false }), 'left');
});

test('D0108-AC-06: 長い字の境目は 55%：実行の帯の右端が 45% ちょうどは left、45.01% は below', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 45), long: true }), 'left');
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 45.01), long: true }), 'below');
});

test('D0108-AC-06: 短い字の境目は 27%：実行の帯の右端が 73% ちょうどは left、73.01% は below', () => {
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 73), long: false }), 'left');
  assert.equal(placeWaitText({ wait: ZERO_WAIT, run: bar(0, 73.01), long: false }), 'below');
});

test('D0090-AC-08: どちらの長さでも、実行の帯が十分広ければ（0〜100%）below。長い字のほうが below にかかりやすい（短い字が below なら長い字も below）', () => {
  for (const end of [40, 45.01, 60, 73.01, 90, 100]) {
    const short = placeWaitText({ wait: ZERO_WAIT, run: bar(0, end), long: false });
    const long = placeWaitText({ wait: ZERO_WAIT, run: bar(0, end), long: true });
    if (short === 'below') assert.equal(long, 'below', `実行の帯の右端 ${end}%`);
  }
});
