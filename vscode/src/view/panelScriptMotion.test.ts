// パネルのスクリプトの動き（D0102）：止めるボタン（AC-10・AC-11）、動きを減らす・動きなし（AC-12・AC-13）、塗る量の 1 秒ごとの更新（AC-07）、
// 描き直しをまたぐ玉の位置（AC-31）。panelScript.ts の PANEL_SCRIPT を node:vm で、偽の DOM と偽の時計の上で動かす（test/fakeDom.ts）。
// まだ無いボタン・印は、探して無いことで落ちる（スクリプトが落ちた形ではなく、見つからない理由で落とす）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PipelineView } from '../domain/pipelineView.ts';
import type { RunListView } from '../domain/runList.ts';
import { bootPanel } from '../test/fakeDom.ts';
import type { BootOptions, FakeNode, PanelHarness } from '../test/fakeDom.ts';
import { bodyWith, panelWith } from '../test/displayFixtures.ts';
import type { Display, Motion } from '../test/displayFixtures.ts';
import { needFunction, needModule } from '../test/needModule.ts';
import { loopSnapshot, runningView, sendBackView, viewAt } from '../test/liveFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';

const NONCE = 'TESTNONCE';
const display = (motion: Motion): Display => ({ motion, retry: 'arrow' });
const LIST = listView([row({ key: 'here|', state: 'running' })]);
const boot = (view: PipelineView, d: Display = display('train'), opts: BootOptions = {}, list: RunListView = LIST): PanelHarness =>
  bootPanel(panelWith(view, NONCE, list, null, d), opts);
const render = (h: PanelHarness, view: PipelineView, d: Display = display('train'), list: RunListView = LIST): void =>
  h.send({ type: 'render', html: bodyWith(view, list, null, d) });

const stopButton = (h: PanelHarness): FakeNode | null => h.doc.querySelector('button[data-motion-stop]');
const svgOf = (h: PanelHarness): FakeNode => {
  const svg = h.doc.querySelector('svg.flow');
  assert.ok(svg !== null, 'svg.flow がある');
  return svg;
};
const isStill = (h: PanelHarness): boolean => svgOf(h).classList.contains('is-still');
const visibleStop = (h: PanelHarness): FakeNode | null => {
  const b = stopButton(h);
  return b === null || b.closest('[hidden]') !== null ? null : b;
};
const needStop = (h: PanelHarness): FakeNode => {
  const b = stopButton(h);
  assert.ok(b !== null, '「動きを止める」のボタン（button[data-motion-stop]）がある（まだ無い）');
  return b;
};
const press = (h: PanelHarness): void => void needStop(h).dispatch('click');
const trainOf = (h: PanelHarness): FakeNode => {
  const t = h.doc.querySelector('line.train');
  assert.ok(t !== null, '玉（line.train）がある（まだ無い）');
  return t;
};
const lit = (h: PanelHarness): string[] => h.doc.querySelectorAll('[data-loop]').filter((l) => l.classList.contains('is-new')).map((l) => l.getAttribute('data-loop')!);

// ---- AC-10・AC-11：止める・戻す ----

test('D0102-AC-10: 「動きを止める」を押すと、図に is-still が付き、ボタンが aria-pressed="true"・「動きを戻す」になる。もう一度押すと戻る', () => {
  const h = boot(runningView(83));
  assert.equal(isStill(h), false);
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'false');
  assert.equal(h.text(needStop(h)), '動きを止める');
  press(h);
  assert.equal(isStill(h), true, '止めた印');
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'true');
  assert.equal(h.text(needStop(h)), '動きを戻す');
  press(h);
  assert.equal(isStill(h), false, '印が外れる');
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'false');
  assert.equal(h.text(needStop(h)), '動きを止める');
});

test('D0102-AC-10: 止めても拡張へは何も送らない（送るのは ready だけ。保存もしない）', () => {
  const h = boot(runningView(83));
  press(h);
  press(h);
  assert.deepEqual(h.posted, [{ type: 'ready' }]);
});

test('D0102-AC-11: 止めたあと、描き直し（同じ実行・別の実行を選び替えた描き直し）をしても、止めた印と aria-pressed="true"・「動きを戻す」が残る', () => {
  const two = listView([row({ key: 'here|' }), row({ key: 'wt.x|', other: true })], { selected: 'here|' });
  const other = listView([row({ key: 'here|' }), row({ key: 'wt.x|', other: true })], { selected: 'wt.x|' });
  const h = boot(runningView(83), display('train'), {}, two);
  press(h);
  render(h, runningView(90), display('train'), two);
  assert.equal(isStill(h), true, '描き直しのあとも止めた印');
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'true');
  assert.equal(h.text(needStop(h)), '動きを戻す');
  render(h, runningView(95), display('train'), other);
  assert.equal(isStill(h), true, '実行を選び替えても止めた印');
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'true');
});

test('D0102-AC-11: パネルを作り直す（スクリプトを読み直す）と、止めていない状態から始まる', () => {
  const first = boot(runningView(83));
  press(first);
  assert.equal(isStill(first), true);
  const second = boot(runningView(83));
  assert.equal(isStill(second), false);
  assert.equal(needStop(second).getAttribute('aria-pressed'), 'false');
});

test('D0102-AC-10: 止めているあいだは、戻る矢印の回数が増えても光らせない（is-new を付けない）。戻すと、また光る', () => {
  const h = boot(sendBackView(1));
  press(h);
  render(h, sendBackView(2));
  assert.deepEqual(lit(h), []);
  press(h);
  render(h, sendBackView(3));
  assert.deepEqual(lit(h), ['send-back']);
});

// ---- AC-12・AC-13：動きなし・動きを減らす ----

test('D0102-AC-12: none の図には「動きを止める」ボタンが無い（「表示の設定」は出る）', () => {
  const h = boot(runningView(83), display('none'));
  assert.equal(stopButton(h), null);
  assert.ok(h.doc.querySelector('button[data-display-settings]') !== null, '表示の設定のボタンは出る（まだ無い）');
});

test('D0102-AC-12: 動きを減らす（reduce）で始めたパネルでは、「動きを止める」ボタンが見えない', () => {
  const h = boot(runningView(83), display('train'), { reducedMotion: true });
  assert.equal(visibleStop(h), null);
  assert.ok(h.doc.querySelector('button[data-display-settings]') !== null, '表示の設定のボタンは出る（まだ無い）');
});

test('D0102-AC-12: 動きを減らすを入れる（change の知らせ）とボタンが隠れ、切ると戻る。止めた印は残って、戻ったときに「止めた」に戻る', () => {
  const h = boot(runningView(83), display('train'), { mediaListener: true });
  assert.ok(visibleStop(h) !== null, '始めはボタンが見える');
  press(h);
  h.setReducedMotion(true);
  assert.equal(visibleStop(h), null, 'OS 入でボタンが隠れる');
  h.setReducedMotion(false);
  assert.ok(visibleStop(h) !== null, 'OS 切でボタンが戻る');
  assert.equal(isStill(h), true, '止めた印は残っている');
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'true');
});

test('D0102-AC-12: change の知らせを持たない環境でも落ちず、次の描き直しで動きを減らすに合わせてボタンが隠れる', () => {
  const h = boot(runningView(83));
  assert.ok(visibleStop(h) !== null, '始めはボタンが見える');
  h.setReducedMotion(true);
  render(h, runningView(90));
  assert.equal(visibleStop(h), null);
});

test('D0102-AC-12: 止めた印は、設定が none の描き直しをまたいで残り、train に戻すと「止めた」に戻る', () => {
  const h = boot(runningView(83));
  press(h);
  render(h, runningView(90), display('none'));
  assert.equal(stopButton(h), null, 'none ではボタンが無い');
  render(h, runningView(95), display('train'));
  assert.equal(isStill(h), true);
  assert.equal(needStop(h).getAttribute('aria-pressed'), 'true');
});

test('D0102-AC-13: 動きを減らす（reduce）では、戻る矢印の回数が増えても is-new が付かない（今の動きのまま）', () => {
  const h = boot(sendBackView(1), display('train'), { reducedMotion: true });
  render(h, sendBackView(2));
  assert.deepEqual(lit(h), []);
});

test('D0102-AC-13: （対照）動きを減らさない通常の環境では、回数が増えると is-new が付く（今のまま通る。守る）', () => {
  const h = boot(sendBackView(1));
  render(h, sendBackView(2));
  assert.deepEqual(lit(h), ['send-back']);
});

// ---- AC-07：塗る量は 1 秒ごとに増える ----

const dashLength = (h: PanelHarness): number => {
  const fill = h.doc.querySelector('line.fill');
  assert.ok(fill !== null, '塗りの線（line.fill）がある（まだ無い）');
  return Number((fill.getAttribute('stroke-dasharray') ?? '').split(/\s+/)[0]);
};

test('D0102-AC-07: fill の動いている段の塗りは、1 秒ごとに fillRatio(経過) × 100 へ置き直される', async () => {
  const mod = await needModule<Record<string, unknown>>(import.meta.url, '../domain/runDisplay.ts');
  const fillRatio = needFunction<(sec: number) => number>(mod, 'fillRatio', 'domain/runDisplay.ts');
  const h = boot(runningView(83), display('fill'));
  assert.ok(Math.abs(dashLength(h) - fillRatio(83) * 100) < 0.1, `読み込み直後は 83 秒の分（${dashLength(h)}）`);
  h.advance(1000);
  assert.ok(Math.abs(dashLength(h) - fillRatio(84) * 100) < 0.1, `1 秒後は 84 秒の分（${dashLength(h)}）`);
  h.advance(9000);
  assert.ok(Math.abs(dashLength(h) - fillRatio(93) * 100) < 0.1, `10 秒後は 93 秒の分（${dashLength(h)}）`);
  assert.equal(h.activeIntervals(), 1, 'タイマーは 1 つだけ（数え上げと同じもの）');
});

test('D0102-AC-07: 止めていても、塗る量は 1 秒ごとに変わる（動きを減らすでも同じ）', async () => {
  const mod = await needModule<Record<string, unknown>>(import.meta.url, '../domain/runDisplay.ts');
  const fillRatio = needFunction<(sec: number) => number>(mod, 'fillRatio', 'domain/runDisplay.ts');
  const stopped = boot(runningView(83), display('fill'));
  press(stopped);
  stopped.advance(2000);
  assert.ok(Math.abs(dashLength(stopped) - fillRatio(85) * 100) < 0.1);
  const reduced = boot(runningView(83), display('fill'), { reducedMotion: true });
  reduced.advance(2000);
  assert.ok(Math.abs(dashLength(reduced) - fillRatio(85) * 100) < 0.1);
});

// ---- AC-31：玉の位置を描き直しで飛ばさない ----

const setTime = (h: PanelHarness, ms: number): void => {
  const a = trainOf(h).getAnimations?.()[0];
  assert.ok(a !== undefined, '玉に動きがある（偽の DOM）');
  a.currentTime = ms;
};
const timeOf = (h: PanelHarness): number | null => trainOf(h).getAnimations?.()[0]?.currentTime ?? null;

test('D0102-AC-31: 同じ実行の同じ段が動いたままの描き直しでは、玉の currentTime が 700 のまま続く', () => {
  const h = boot(runningView(83));
  setTime(h, 700);
  render(h, runningView(84));
  assert.equal(timeOf(h), 700);
  render(h, runningView(90));
  assert.equal(timeOf(h), 700, '何度描き直しても');
});

test('D0102-AC-31: 動いている段が替わった描き直しでは、0 から始まる', () => {
  const h = boot(runningView(83));
  setTime(h, 700);
  // D0102 で直した：描き直しの見本は、別の段（検証。最初の見本は設計）が動いている図にする（動いている段が無い図には玉が出ない）
  const before = trainOf(h).getAttribute('data-train');
  render(h, viewAt(loopSnapshot({ running: true }), 83));
  const after = trainOf(h).getAttribute('data-train');
  assert.ok(after !== null && after !== before, `動いている段が替わった（${before} → ${after}）`);
  assert.equal(timeOf(h), 0);
});

test('D0102-AC-31: 実行を選び替えた描き直しでは、0 から始まる', () => {
  const a = listView([row({ key: 'here|' }), row({ key: 'wt.x|', other: true })], { selected: 'here|' });
  const b = listView([row({ key: 'here|' }), row({ key: 'wt.x|', other: true })], { selected: 'wt.x|' });
  const h = boot(runningView(83), display('train'), {}, a);
  setTime(h, 700);
  render(h, runningView(84), display('train'), b);
  assert.equal(timeOf(h), 0);
});

test('D0102-AC-31: getAnimations の無い環境でも、描き直しで落ちない（玉は出たまま）', () => {
  const h = boot(runningView(83), display('train'), { noAnimations: true });
  render(h, runningView(84));
  assert.ok(h.doc.querySelector('line.train') !== null, '玉がある（まだ無い）');
});
