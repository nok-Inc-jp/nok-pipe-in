// 失敗の跡（D0102。retry=heal）の図：やり直しで合格した判定の節に赤の点線の外枠と文字、戻る矢印は「やり直し N回」（AC-14・AC-15）。
// arrow のときは今の図のまま（AC-16。玉・塗り・光の面と点の流れの印だけが違う）。healed は domain/retryTrace.ts の healedNodes の結果
// （節の id → 失敗の数）だが、ここでは同じ形の Map を直接渡して、図の描き方だけを確かめる（healedNodes 自体は domain/retryTrace.test.ts）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PipelineView } from '../domain/pipelineView.ts';
import { runEntry as checkRun, checkEntry, checkView, stageDef } from '../test/checkFixtures.ts';
import { PIPE_THREE_FAILS, devSnapshot, flowWith, nodeGroup, pipeSnapshot, tagsWithClass, textsWithClass, viewOfSnap } from '../test/displayFixtures.ts';
import type { Motion, Retry } from '../test/displayFixtures.ts';
import { gStage, groupView } from '../test/groupFixtures.ts';
import { finishedView, loopSnapshot, runningView, sendBackView, viewAt, waitingView } from '../test/liveFixtures.ts';

const draw = (view: PipelineView, retry: Retry, healed: ReadonlyMap<string, number> = new Map(), motion: Motion = 'none'): string =>
  flowWith(view.nodes, new Set(), null, view.frames, { motion, retry, healed });
const viewBoxHeight = (svg: string): number => Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)?.[1] ?? Number.NaN);
const loopOf = (svg: string, id: string): string => new RegExp(`<g class="loop[^"]*" data-loop="${id}"[\\s\\S]*?</g>`).exec(svg)?.[0] ?? '';
const WORD = (n: number): string => `${n}回失敗 → やり直しで合格`;

// ---- AC-14：開発フロー ----

const DEV_PASSED = viewOfSnap(devSnapshot({ fails: 1, final: 'PASSED' }));

test('D0102-AC-14: heal で、やり直しで合格した開発フローの判定の節に、赤の点線の外枠（rect.heal-ring）と文字「1回失敗 → やり直しで合格」が出る', () => {
  const svg = draw(DEV_PASSED, 'heal', new Map([['verdict', 1]]));
  const group = nodeGroup(svg, 'verdict');
  assert.ok(group !== '', '判定の節がある');
  assert.equal(tagsWithClass(group, 'rect', 'heal-ring').length, 1, '外枠が 1 つ（まだ無い）');
  const words = textsWithClass(group, 'heal-word');
  assert.equal(words.length, 1, '失敗の文字が 1 つ（まだ無い）');
  assert.equal(words[0]!.inner, WORD(1));
});

test('D0102-AC-14: 外枠は判定の節の形（ひし形の外接）より大きく、節の後ろ（先に）に描く', () => {
  const group = nodeGroup(draw(DEV_PASSED, 'heal', new Map([['verdict', 1]])), 'verdict');
  const ring = tagsWithClass(group, 'rect', 'heal-ring')[0];
  assert.ok(ring !== undefined, '外枠がある（まだ無い）');
  const w = Number(/width="([\d.]+)"/.exec(ring)?.[1]);
  assert.ok(w >= 124, `幅 ${w} は判定の節の幅（124）以上`);
  assert.ok(group.indexOf('heal-ring') < group.indexOf('class="shape'), '形より先に描く');
});

test('D0102-AC-14: 戻る矢印（send-back）が loop is-heal になり、札が「やり直し 1回」に替わる', () => {
  const loop = loopOf(draw(DEV_PASSED, 'heal', new Map([['verdict', 1]])), 'send-back');
  assert.match(loop, /^<g class="loop[^"]*\bis-heal\b/, 'is-heal（まだ無い）');
  assert.match(loop, /<text class="loop-label"[^>]*>やり直し 1回<\/text>/);
  assert.doesNotMatch(loop, /差し戻し 1回/);
});

test('D0102-AC-14: 枠の外の節は、文字のために節の下に 16px 空ける（図の高さが 16 増える）。arrow では増えない', () => {
  const healed = new Map([['verdict', 1]]);
  assert.equal(viewBoxHeight(draw(DEV_PASSED, 'heal', healed)) - viewBoxHeight(draw(DEV_PASSED, 'arrow', healed)), 16);
  assert.equal(viewBoxHeight(draw(DEV_PASSED, 'arrow', healed)), viewBoxHeight(draw(DEV_PASSED, 'arrow')));
});

test('D0102-AC-14: 2 回失敗なら「2回失敗 → やり直しで合格」「やり直し 2回」', () => {
  const view = viewOfSnap(devSnapshot({ fails: 2, final: 'PASSED' }));
  const svg = draw(view, 'heal', new Map([['verdict', 2]]));
  assert.equal(textsWithClass(nodeGroup(svg, 'verdict'), 'heal-word')[0]?.inner, WORD(2));
  assert.match(loopOf(svg, 'send-back'), /やり直し 2回/);
});

test('D0102-AC-14: heal でも、healed に無い節（最初から合格・不合格のまま終わった・不合格のあと動いている）には外枠も文字も出ず、arrow と同じ図', () => {
  for (const view of [finishedView(), sendBackView(2), viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' })), viewOfSnap(loopSnapshot({ sendBack: 1, running: true }), 0)]) {
    const heal = draw(view, 'heal', new Map());
    assert.doesNotMatch(heal, /heal-ring|heal-word|is-heal/);
    assert.equal(heal, draw(view, 'arrow'), '図が arrow と同じ');
  }
});

test('D0102-AC-14: 確認の修正の依頼（revise:<段> の矢印と「修正 N回」）は、heal でも今のまま', () => {
  const svg = draw(DEV_PASSED, 'heal', new Map([['verdict', 1]]));
  assert.match(svg, /data-loop="revise:requirements"/);
  assert.doesNotMatch(loopOf(svg, 'revise:requirements'), /is-heal/);
});

test('D0102-AC-14: 外から来た文字は足さない：外枠・文字・札は数と決まった言葉だけ', () => {
  const svg = draw(DEV_PASSED, 'heal', new Map([['verdict', 1]]));
  assert.match(svg, /<text class="heal-word"[^>]*>1回失敗 → やり直しで合格<\/text>/);
  assert.doesNotMatch(svg, /<img|onerror/);
});

// ---- AC-15：パイプ ----

const PIPE_PASSED = viewOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED' }));

test('D0102-AC-15: パイプで自分をやり直す判定（矢印が無い）は、外枠と文字だけが出る（loop is-heal は出ない）。数はその段の不合格の数', () => {
  const svg = draw(PIPE_PASSED, 'heal', new Map([['check:a', 2], ['check:b', 1]]));
  assert.equal(textsWithClass(nodeGroup(svg, 'check:a'), 'heal-word')[0]?.inner, WORD(2));
  assert.equal(textsWithClass(nodeGroup(svg, 'check:b'), 'heal-word')[0]?.inner, WORD(1));
  assert.equal(tagsWithClass(nodeGroup(svg, 'check:a'), 'rect', 'heal-ring').length, 1);
  assert.equal(tagsWithClass(nodeGroup(svg, 'check:b'), 'rect', 'heal-ring').length, 1);
  assert.doesNotMatch(svg, /is-heal/);
  assert.equal(viewBoxHeight(svg) - viewBoxHeight(draw(PIPE_PASSED, 'arrow')), 32, '2 つの節で 16px ずつ');
});

test('D0102-AC-15: 前の段へ戻す判定（on_fail あり）は、判定の節の戻る矢印（data-loop="check:<段>"）が is-heal・「やり直し N回」になる', () => {
  const stages = [stageDef({ name: 'draw' }), stageDef({ name: 'verify', check: { on_fail: 'draw', max_retries: 2 } })];
  const runs = [checkRun('draw', 1), checkRun('verify', 2), checkEntry({ stage: 'verify', status: 'fail', attempt: 1 }), checkRun('draw', 3), checkRun('verify', 4), checkEntry({ stage: 'verify', status: 'pass', attempt: 2 })];
  const view = checkView(runs, { pipe: 'p', stages, final: 'PASSED' });
  const svg = draw(view, 'heal', new Map([['check:verify', 1]]));
  assert.equal(textsWithClass(nodeGroup(svg, 'check:verify'), 'heal-word')[0]?.inner, WORD(1));
  const loop = loopOf(svg, 'check:verify');
  assert.match(loop, /^<g class="loop[^"]*\bis-heal\b/, 'is-heal（まだ無い）');
  assert.match(loop, /やり直し 1回/);
});

test('D0102-AC-15: 並列の枠の中の判定の節は、節の下を空けず、2 行目の文字を短い「N回失敗→合格」に替え、長い文は <title> に入れる', () => {
  const stages = [gStage('survey'), gStage('flow', 'draw', { check: { on_fail: null, max_retries: 3 } }), gStage('klass', 'draw'), gStage('report')];
  const runs = [checkRun('survey', 1), checkRun('flow', 2), checkEntry({ stage: 'flow', status: 'fail', attempt: 1 }), checkRun('flow', 3), checkEntry({ stage: 'flow', status: 'pass', attempt: 2 }), checkRun('klass', 4), checkRun('report', 5)];
  const view = groupView(runs, { stages, final: 'PASSED' });
  const svg = draw(view, 'heal', new Map([['check:flow', 1]]));
  const group = nodeGroup(svg, 'check:flow');
  assert.ok(group !== '', '枠の中に判定の節がある');
  assert.equal(tagsWithClass(group, 'rect', 'heal-ring').length, 1, '外枠（まだ無い）');
  assert.equal(textsWithClass(group, 'heal-word')[0]?.inner, '1回失敗→合格');
  assert.ok(group.includes(WORD(1)), '長い文は <title> に入る');
  assert.equal(viewBoxHeight(svg), viewBoxHeight(draw(view, 'arrow')), '枠の中は下を空けない');
});

// ---- AC-16：arrow は今の図のまま ----

const STRIP = [/<line class="train"[^>]*\/>/g, /<line class="fill[^"]*"[^>]*\/>/g, /<rect class="glow"[^>]*\/>/g, / data-motion="[^"]*"/g];
const strip = (svg: string): string => STRIP.reduce((s, re) => s.replace(re, ''), svg);
const VIEWS: [string, PipelineView][] = [
  ['動いている', runningView(83)],
  ['終わった', finishedView()],
  ['確認待ち', waitingView(40)],
  ['差し戻し 2 回', sendBackView(2)],
  ['枠', groupView([checkRun('survey', 1)])],
  ['パイプ（判定）', PIPE_PASSED],
  ['開発フロー（合格）', DEV_PASSED],
];

for (const [name, view] of VIEWS) {
  test(`D0102-AC-16: arrow の図（${name}）は、玉・塗り・光の面・data-motion を除くと、動きなしの図と同じ。点の流れの印（is-flowing）はどこにも無い`, () => {
    const none = draw(view, 'arrow', new Map(), 'none');
    assert.match(none, /<svg class="flow"[^>]* data-motion="none"/, 'data-motion（まだ無い）');
    for (const motion of ['train', 'fill'] as const) {
      assert.equal(strip(draw(view, 'arrow', new Map(), motion)), strip(none), motion);
    }
    assert.doesNotMatch(none, /is-flowing|heal-ring|heal-word|is-heal|class="train"|class="fill|class="glow"/);
  });

  test(`D0102-AC-16: 図（${name}）は、heal で healed が空なら arrow と同じ（動きの設定ごとに）`, () => {
    for (const motion of ['train', 'fill', 'none'] as const) {
      assert.equal(draw(view, 'heal', new Map(), motion), draw(view, 'arrow', new Map(), motion), motion);
    }
  });
}

test('D0102-AC-16: opts を省いた図は、train・arrow の図と同じ（既定）。arrow では healed を渡しても跡は出ない', () => {
  const view = viewAt(loopSnapshot({ sendBack: 1, running: true }), 30);
  assert.equal(flowWith(view.nodes, new Set(), null, view.frames), draw(view, 'arrow', new Map(), 'train'));
  const healed = new Map([['verdict', 1]]);
  assert.equal(draw(DEV_PASSED, 'arrow', healed), draw(DEV_PASSED, 'arrow'));
});

// ---- AC-27（画面で見つけた重なり）：失敗の跡の文字は外枠の下の辺より下に置く ----

test('D0102-AC-27: 失敗の跡の文字の上端（基線から 10px 上）は、外枠（heal-ring）の下の辺より下にある（文字が点線に重ならない）', () => {
  const group = nodeGroup(draw(DEV_PASSED, 'heal', new Map([['verdict', 1]])), 'verdict');
  const ring = tagsWithClass(group, 'rect', 'heal-ring')[0]!;
  const ringBottom = Number(/ y="([\d.]+)"/.exec(ring)?.[1]) + Number(/height="([\d.]+)"/.exec(ring)?.[1]);
  const word = /<text class="heal-word"[^>]* y="([\d.]+)"/.exec(group);
  assert.ok(word !== null, '失敗の文字がある');
  const top = Number(word[1]) - 10;
  assert.ok(top > ringBottom, `文字の上端 ${top} は外枠の下の辺 ${ringBottom} より下`);
});
