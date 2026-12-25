// 「かかった時間」（D0111・純粋）：時系列のモデルから、段の実行と確認待ちを 1 行ずつに並べる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { finishedGantt } from '../test/ganttFixtures.ts';
import { runningView, waitingView } from '../test/liveFixtures.ts';
import { buildPipelineView } from './pipelineView.ts';
import type { GanttModel, GanttRow } from './gantt.ts';
import type { TimeBars } from './timeBars.ts';

const build = async (g: GanttModel, waitingSec?: number | null, running?: readonly { label: string; sec: number }[]): Promise<TimeBars | null> =>
  needFunction<(g: GanttModel, waitingSec?: number | null, running?: readonly { label: string; sec: number }[]) => TimeBars | null>(await needModule(import.meta.url, './timeBars.ts'), 'buildTimeBars', 'domain/timeBars.ts')(g, waitingSec, running);
const bars = async (g: GanttModel): Promise<TimeBars> => {
  const b = await build(g);
  assert.ok(b, '時間の行が作れる');
  return b;
};
const model = (rows: GanttRow[], p: Partial<GanttModel> = {}): GanttModel => ({ rows, omittedRows: 0, totalSec: 100, ticks: [0], live: false, hasTimes: true, ...p });
const run = (label: string, startSec: number, endSec: number, p: Partial<GanttRow> = {}): GanttRow => ({ seq: 1, label, agent: null, run: { startSec, endSec, failed: false, live: false }, wait: null, ...p });

test('D0111-AC-14: 段の実行と、人の確認を待った時間が 1 行ずつ、起きた順に並ぶ', async () => {
  const b = await bars(waitingView(40).gantt);
  assert.deepEqual(b.rows.map((r) => [r.kind, r.label]), [['run', '要件定義'], ['wait', 'あなたの確認']]);
  assert.equal(b.rows[1]!.live, true);
  assert.ok(b.rows[1]!.seconds > 0);
});

test('D0111-AC-14: 1 行ごとに、長さ（秒）・始まりと終わりの割合・不合格・いま動いているかを持つ', async () => {
  const b = await bars(model([run('実装 1 回目', 0, 25), run('検証 1 回目', 25, 50, { run: { startSec: 25, endSec: 50, failed: true, live: false } }), run('実装 2 回目', 50, 100, { run: { startSec: 50, endSec: 100, failed: false, live: true } })]));
  assert.deepEqual(b.rows.map((r) => [r.seconds, r.start, r.end, r.failed, r.live]), [
    [25, 0, 0.25, false, false],
    [25, 0.25, 0.5, true, false],
    [50, 0.5, 1, false, true],
  ]);
});

test('D0111-AC-14: 時刻の記録が無い行は出さない。1 つも読めなければ null', async () => {
  const b = await bars(model([run('a', 0, 100), run('b', 0, 0, { run: null })]));
  assert.deepEqual(b.rows.map((r) => r.label), ['a']);
  assert.equal(await build(model([run('b', 0, 0, { run: null })], { hasTimes: false, totalSec: 0 })), null);
});

test('D0111-AC-14: 全体の長さが 0 でも、割合は 0〜1 に収まる', async () => {
  const b = await bars(model([run('a', 0, 0)], { totalSec: 0 }));
  assert.deepEqual([b.rows[0]!.start, b.rows[0]!.end], [0, 0]);
});

test('D0111-AC-14: 行が多いときは新しいほうの 20 行だけにし、省いた数を持つ（時系列で省いた分も足す）', async () => {
  const rows = Array.from({ length: 25 }, (_, i) => run(`s${i}`, i, i + 1));
  const b = await bars(model(rows, { omittedRows: 3 }));
  assert.equal(b.rows.length, 20);
  assert.equal(b.rows.at(-1)!.label, 's24');
  assert.equal(b.omitted, 8);
});

test('D0111-AC-14: 終わった実行・動いている実行の見本でも作れる', async () => {
  assert.ok((await bars(runningView(83).gantt)).rows.some((r) => r.live));
  const done = await bars(buildPipelineView(finishedGantt()).gantt);
  assert.ok(done.rows.length > 0 && done.rows.every((r) => !r.live && r.start >= 0 && r.end <= 1 && r.start <= r.end));
});

test('D0111-AC-14: 時系列に待ちの帯が無い確認待ち（返事を受け付けている確認）は、待っている秒から行を足す。ほかの棒は、そのぶん縮む', async () => {
  const g = model([run('要件定義', 0, 60)], { totalSec: 60 });
  assert.deepEqual((await build(g, 40))!.rows.map((r) => [r.kind, r.label, r.seconds, r.start, r.end, r.live]), [
    ['run', '要件定義', 60, 0, 0.6, false],
    ['wait', 'あなたの確認', 40, 0.6, 1, true],
  ]);
  assert.equal((await build(g, null))!.rows.length, 1, '待っていなければ足さない');
  const waiting = waitingView(40).gantt;
  assert.deepEqual(await build(waiting, 40), await build(waiting), '待ちの帯がもうあるときは足さない');
});

test('D0111-AC-14: 並列の枠で同時に動いている段は、時系列に帯が 1 本しか無くても、段ごとに 1 行ずつ出る。始まった順に並ぶ', async () => {
  const g = model([run('調べる', 0, 20), run('クラス図', 60, 100, { run: { startSec: 60, endSec: 100, failed: false, live: true } })], { live: true });
  const running = [{ label: '流れ図', sec: 50 }, { label: 'クラス図', sec: 40 }];
  assert.deepEqual((await build(g, null, running))!.rows.map((r) => [r.label, r.seconds, r.start, r.end, r.live]), [
    ['調べる', 20, 0, 0.2, false],
    ['流れ図', 50, 0.5, 1, true],
    ['クラス図', 40, 0.6, 1, true],
  ]);
});
