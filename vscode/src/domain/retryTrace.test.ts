// 失敗の跡（D0102）の元：検証の不合格の数（failCountOf）・直して合格した判定の節（healedNodes）・一覧の跡の文（retryTraceText）。
// domain/retryTrace.ts と RunRow.fails は、実装の段で入るまで、動的 import と型に頼らない読みで扱う（まだ無いことを理由に落ちる）。
// 純粋な関数：時計・vscode・node: を読まない（architectureDisplay.test.ts が見る）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PipelineView } from './pipelineView.ts';
import type { RunRow } from './runList.ts';
import { needFunction, needModule } from '../test/needModule.ts';
import { PIPE_THREE_FAILS, devSnapshot, pipeSnapshot, rowOfSnap, viewOfSnap } from '../test/displayFixtures.ts';
import { loopSnapshot } from '../test/liveFixtures.ts';
import { row } from '../test/runListFixtures.ts';

interface RetryTrace {
  failCountOf: (view: PipelineView) => number;
  healedNodes: (view: PipelineView) => Map<string, number>;
  retryTraceText: (row: RunRow) => string | null;
}
const load = async (): Promise<RetryTrace> => {
  const mod = await needModule<Record<string, unknown>>(import.meta.url, './retryTrace.ts');
  return {
    failCountOf: needFunction(mod, 'failCountOf', 'domain/retryTrace.ts'),
    healedNodes: needFunction(mod, 'healedNodes', 'domain/retryTrace.ts'),
    retryTraceText: needFunction(mod, 'retryTraceText', 'domain/retryTrace.ts'),
  };
};
const entries = (m: Map<string, number>): [string, number][] => [...m.entries()];
const withFails = (p: Partial<RunRow>, fails: number): RunRow => ({ ...row(p), fails }) as RunRow;

// ---- failCountOf ----

test('D0102-AC-17: 検証の不合格の数は、開発フローは sendBacks の数', async () => {
  const { failCountOf } = await load();
  assert.equal(failCountOf(viewOfSnap(devSnapshot({ fails: 0, final: 'PASSED' }))), 0);
  assert.equal(failCountOf(viewOfSnap(devSnapshot({ fails: 1, final: 'PASSED' }))), 1);
  assert.equal(failCountOf(viewOfSnap(devSnapshot({ fails: 2, final: 'TEST_FAILED' }))), 2);
});

test('D0102-AC-18: 検証の不合格の数は、パイプは全部の段の判定の不合格の合計（2 段で 2 回と 1 回なら 3）', async () => {
  const { failCountOf } = await load();
  assert.equal(failCountOf(viewOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED' }))), 3);
  assert.equal(failCountOf(viewOfSnap(pipeSnapshot({ results: { a: ['pass'] }, final: 'PASSED' }))), 0);
});

test('D0102-AC-18: attempt の無い古い記録でも、不合格の数は並びの数で同じに数える（開発フローもパイプも）', async () => {
  const { failCountOf } = await load();
  assert.equal(failCountOf(viewOfSnap(devSnapshot({ fails: 2, final: 'PASSED', oldShape: true }))), 2);
  assert.equal(failCountOf(viewOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED', oldShape: true }))), 3);
});

test('D0102-AC-17: 不合格の数は、動いている実行（不合格のあと実装のやり直し中）でも数える', async () => {
  const { failCountOf } = await load();
  assert.equal(failCountOf(viewOfSnap(loopSnapshot({ sendBack: 2, running: true }))), 2);
});

// ---- healedNodes ----

test('D0102-AC-14: 直して合格した開発フローの判定の節（verdict）が 1 回失敗として返る', async () => {
  const { healedNodes } = await load();
  assert.deepEqual(entries(healedNodes(viewOfSnap(devSnapshot({ fails: 1, final: 'PASSED' })))), [['verdict', 1]]);
  assert.deepEqual(entries(healedNodes(viewOfSnap(devSnapshot({ fails: 3, final: 'PASSED' })))), [['verdict', 3]]);
});

test('D0102-AC-14: 開発フローでも、最初から合格・不合格のまま終わった・不合格のあと動いている実行は、跡の節が無い', async () => {
  const { healedNodes } = await load();
  for (const [what, view] of [
    ['不合格が無い', viewOfSnap(devSnapshot({ fails: 0, final: 'PASSED' }))],
    ['不合格で終わった', viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' }))],
    ['不合格のあと動いている', viewOfSnap(loopSnapshot({ sendBack: 1, running: true }))],
  ] as const) {
    assert.deepEqual(entries(healedNodes(view)), [], what);
  }
});

test('D0102-AC-15: パイプは、判定の節 check:<段> が done で、その段の結果に不合格がある節だけが、その段の不合格の数で返る', async () => {
  const { healedNodes } = await load();
  const view = viewOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED' }));
  assert.deepEqual(entries(healedNodes(view)).sort(), [['check:a', 2], ['check:b', 1]]);
  const clean = viewOfSnap(pipeSnapshot({ results: { a: ['pass'], b: ['fail', 'pass'] }, final: 'PASSED' }));
  assert.deepEqual(entries(healedNodes(clean)), [['check:b', 1]], '不合格の無い段の節は返らない');
});

test('D0102-AC-15: パイプで最新の判定が不合格（まだ合格していない）・まだ検証が無い判定の節は返らない', async () => {
  const { healedNodes } = await load();
  assert.deepEqual(entries(healedNodes(viewOfSnap(pipeSnapshot({ results: { a: ['fail', 'fail'] }, final: null })))), []);
  assert.deepEqual(entries(healedNodes(viewOfSnap(pipeSnapshot({ results: { a: ['fail', 'fail', 'fail', 'fail'] }, final: 'TEST_FAILED' })))), []);
  assert.deepEqual(entries(healedNodes(viewOfSnap(pipeSnapshot({ results: { a: [] }, final: null })))), []);
});

test('D0102-AC-18: attempt の無い古い記録でも、跡の節は新しい記録と同じ数で返る', async () => {
  const { healedNodes } = await load();
  assert.deepEqual(entries(healedNodes(viewOfSnap(devSnapshot({ fails: 1, final: 'PASSED', oldShape: true })))), [['verdict', 1]]);
  const old = viewOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED', oldShape: true }));
  assert.deepEqual(entries(healedNodes(old)).sort(), [['check:a', 2], ['check:b', 1]]);
});

// ---- retryTraceText ----

const WORDS = '検証で不合格';

test('D0102-AC-17: 不合格が 0 回なら、どの状態の行でも跡の文は null（fails が無い古い写しも 0 として読む）', async () => {
  const { retryTraceText } = await load();
  for (const state of ['waiting', 'running', 'idle', 'done'] as const) {
    assert.equal(retryTraceText(withFails({ state, result: state === 'done' ? '合格' : null }, 0)), null, state);
  }
  assert.equal(retryTraceText(row({ state: 'done', result: '合格' })), null, 'fails の項目が無い写し');
});

test('D0102-AC-17（D0111 で言葉をそろえた）: 終わった行で結果が「合格」なら「N 回不合格、直して合格」', async () => {
  const { retryTraceText } = await load();
  assert.equal(retryTraceText(withFails({ state: 'done', result: '合格' }, 1)), '1 回不合格、直して合格');
  assert.equal(retryTraceText(withFails({ state: 'done', result: '合格' }, 3)), '3 回不合格、直して合格');
});

test('D0102-AC-17: 終わった行で結果が「不合格」（TEST_FAILED）なら「検証で不合格」', async () => {
  const { retryTraceText } = await load();
  assert.equal(retryTraceText(withFails({ state: 'done', result: '不合格' }, 1)), WORDS);
  assert.equal(retryTraceText(withFails({ state: 'done', result: '不合格' }, 4)), WORDS);
});

// 設計の確認で人が決めた：段が失敗・中止・実行できずで終わった行は「N 回不合格」。「検証で不合格」は TEST_FAILED だけ
for (const result of ['段が失敗', '中止', '実行できず', null, '知らない結果']) {
  test(`D0102-AC-17: 終わった行で結果が「${String(result)}」なら「N 回不合格」（「検証で不合格」にも「直して合格」にもしない）`, async () => {
    const { retryTraceText } = await load();
    assert.equal(retryTraceText(withFails({ state: 'done', result }, 2)), '2 回不合格');
  });
}

for (const state of ['running', 'waiting', 'idle'] as const) {
  test(`D0102-AC-17: 終わっていない行（${state}）は「N 回不合格」`, async () => {
    const { retryTraceText } = await load();
    assert.equal(retryTraceText(withFails({ state }, 1)), '1 回不合格');
    assert.equal(retryTraceText(withFails({ state }, 3)), '3 回不合格');
  });
}

test('D0102-AC-17: 跡の文は attempt を読まず、行の fails と状態だけで決まる（同じ行の値からは同じ文）', async () => {
  const { retryTraceText } = await load();
  const a = withFails({ state: 'done', result: '合格' }, 2);
  assert.equal(retryTraceText(a), retryTraceText({ ...a }));
});

// ---- 一覧の行の組み立て（summarizeRun）が不合格の数を入れる ----

test('D0102-AC-17: summarizeRun の行に fails が入る：1 回不合格のあと合格で終わった開発フロー・不合格で終わった・不合格のあと動いている', () => {
  assert.equal((rowOfSnap(devSnapshot({ fails: 1, final: 'PASSED' })) as { fails?: number }).fails, 1);
  assert.equal((rowOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' })) as { fails?: number }).fails, 1);
  assert.equal((rowOfSnap(loopSnapshot({ sendBack: 1, running: true }), 'here|', 30) as { fails?: number }).fails, 1);
});

test('D0102-AC-17: 不合格の無い実行の行は、跡を出さない（fails は 0 か項目なし）', () => {
  const fails = (rowOfSnap(devSnapshot({ fails: 0, final: 'PASSED' })) as { fails?: number }).fails;
  assert.ok(fails === undefined || fails === 0, `fails: ${String(fails)}`);
});

test('D0102-AC-18: summarizeRun の行の fails は、パイプでは全部の判定の不合格の合計（3 回）。attempt の無い古い記録でも同じ', () => {
  assert.equal((rowOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED' })) as { fails?: number }).fails, 3);
  assert.equal((rowOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED', oldShape: true })) as { fails?: number }).fails, 3);
});

test('D0102-AC-17: 行の状態と結果の言葉は、本物の記録から作った行でも跡の文に結びつく（合格 → 直して合格、不合格 → 検証で不合格、段が失敗 → N 回不合格）', async () => {
  const { retryTraceText } = await load();
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 1, final: 'PASSED' }))), '1 回不合格、直して合格');
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' }))), WORDS);
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 1, final: 'STAGE_ERROR' }))), '1 回不合格');
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 1, final: 'STOPPED_BY_HUMAN' }))), '1 回不合格');
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 1, final: 'BLOCKED' }))), '1 回不合格');
  assert.equal(retryTraceText(rowOfSnap(loopSnapshot({ sendBack: 1, running: true }), 'here|', 30)), '1 回不合格');
  assert.equal(retryTraceText(rowOfSnap(pipeSnapshot({ results: PIPE_THREE_FAILS, final: 'PASSED' }))), '3 回不合格、直して合格');
  assert.equal(retryTraceText(rowOfSnap(devSnapshot({ fails: 0, final: 'PASSED' }))), null);
});
