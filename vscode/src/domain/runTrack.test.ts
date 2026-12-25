// 道のりの形（D0111・純粋）：図の状態から、段（駅）の並び・状態・回数・確認の札・枠・差し戻しを作る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { checkEntry, checkView, runEntry, stageDef } from '../test/checkFixtures.ts';
import { devSnapshot, pipeSnapshot, viewOfSnap } from '../test/displayFixtures.ts';
import { snapshot, stageRunEntry, stateJson } from '../test/fixtures.ts';
import { GROUP_STAGES, groupView, liveLog } from '../test/groupFixtures.ts';
import { finishedView, runningSnapshot, runningView, sendBackView, viewAt, waitingSnapshot, waitingView } from '../test/liveFixtures.ts';
import type { PipelineView } from './pipelineView.ts';
import type { Track, TrackStop } from './runTrack.ts';

const buildTrack = async (view: PipelineView): Promise<Track | null> =>
  needFunction<(v: PipelineView) => Track | null>(await needModule(import.meta.url, './runTrack.ts'), 'buildTrack', 'domain/runTrack.ts')(view);
const track = async (view: PipelineView): Promise<Track> => {
  const t = await buildTrack(view);
  assert.ok(t, '道のりが作れる');
  return t;
};
const stopsOf = (t: Track): TrackStop[] => t.items.flatMap((i) => (i.kind === 'stop' ? [i.stop] : i.stops));
const stop = (t: Track, stage: string): TrackStop => {
  const s = stopsOf(t).find((x) => x.stage === stage);
  assert.ok(s, `駅 ${stage} がある`);
  return s;
};

test('D0111-AC-01: 段ごとに駅が 1 つあり、名前・時間・費用を持つ。まだの段は時間も費用も無い', async () => {
  const t = await track(waitingView(40));
  assert.deepEqual(stopsOf(t).map((s) => s.label), ['要件定義', '設計', 'テスト先行', '実装', '検証']);
  const first = stop(t, 'requirements');
  assert.equal(typeof first.durationSec, 'number');
  assert.equal(typeof first.costUsd, 'number');
  assert.deepEqual([stop(t, 'design').durationSec, stop(t, 'design').costUsd, stop(t, 'design').round], [null, null, 0]);
});

test('D0111-AC-01: 動いている段は、始まりからの経過秒を持つ（1 秒ごとに数え上げる元）', async () => {
  const s = stop(await track(runningView(83)), 'design');
  assert.equal(s.state, 'running');
  assert.equal(s.runningSec, 83);
});

test('D0111-AC-02: 駅の状態は、まだ・動いている・確認待ち・済み・失敗に分かれる', async () => {
  const waiting = await track(waitingView(40));
  assert.deepEqual(stopsOf(waiting).map((s) => s.state), ['waiting', 'pending', 'pending', 'pending', 'pending']);
  const running = await track(runningView(1));
  assert.deepEqual(stopsOf(running).map((s) => s.state).slice(0, 3), ['done', 'running', 'pending']);
  const failed = await track(viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' })));
  assert.equal(stop(failed, 'test').state, 'failed');
  assert.equal(stop(failed, 'implement').state, 'done');
  const error = await track(viewOfSnap(snapshot({ stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1, isError: true })], final: 'STAGE_ERROR' }) })));
  assert.equal(stop(error, 'requirements').state, 'failed');
});

test('D0111-AC-03: 確認のある段だけが札を持つ。確認待ち・確認済み・これからの 3 つ。確認を省いた段には出ない', async () => {
  const waiting = await track(waitingView(40));
  assert.deepEqual(stopsOf(waiting).map((s) => s.review), ['waiting', 'todo', 'todo', null, null]);
  const approved = snapshot({
    stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1 }), { stage: 'requirements', review: 'approved' }] }),
    stageLogs: [liveLog(2, 'design')],
  });
  assert.equal(stop(await track(viewOfSnap(approved)), 'requirements').review, 'approved');
  assert.equal(stop(await track(runningView(1)), 'requirements').review, null, '確認の記録が無いまま先の段が動いている');
  const skipped = await track(viewOfSnap(devSnapshot({ fails: 0, final: 'PASSED' })));
  assert.equal(stop(skipped, 'requirements').review, null, '確認を聞かずに進んだ段には札を出さない');
});

test('D0111-AC-04: 並列の枠の段は、1 つの枠にまとまる。枠の名前と、中の段の並びを持つ', async () => {
  const t = await track(groupView([runEntry('survey', 1)], { stageLogs: [liveLog(2, 'flow'), liveLog(3, 'klass')] }));
  assert.deepEqual(t.items.map((i) => (i.kind === 'stop' ? i.stop.stage : `${i.name}:${i.stops.map((s) => s.stage).join('+')}`)), ['survey', 'draw:flow+klass', 'report']);
  const frame = t.items[1]!;
  assert.ok(frame.kind === 'frame');
  assert.equal(frame.status, 'running');
  assert.deepEqual(frame.stops.map((s) => s.state), ['running', 'running']);
  assert.equal(GROUP_STAGES.length, stopsOf(t).length);
});

test('D0111-AC-05: 終わった実行で 1 度も流れていない段は「通らなかった」。終わるまでは「まだ」', async () => {
  const stages = ['a', 'b', 'c'].map((name) => stageDef({ name }));
  const mid = await track(checkView([runEntry('a', 1)], { pipe: 'p', stages }));
  assert.deepEqual(stopsOf(mid).map((s) => s.state), ['done', 'pending', 'pending']);
  const end = await track(checkView([runEntry('a', 1), runEntry('c', 2)], { pipe: 'p', stages, final: 'PASSED' }));
  assert.deepEqual(stopsOf(end).map((s) => s.state), ['done', 'skipped', 'done']);
});

test('D0111-AC-06: やり直した段は回数を持ち、不合格の段から戻り先の段への差し戻しが回数つきで入る', async () => {
  const t = await track(finishedView());
  assert.equal(stop(t, 'implement').round, 3);
  assert.equal(stop(t, 'test').round, 3);
  assert.deepEqual(t.loops, [{ from: 'test', to: 'implement', count: 2 }]);
  assert.deepEqual([stop(t, 'test').fails, stop(t, 'test').healed, stop(t, 'test').state], [2, true, 'done']);
});

test('D0111-AC-06: 差し戻してやり直しているあいだ、検証の駅は「まだ」に戻り、不合格の回数を持つ', async () => {
  const snap = snapshot({
    stateJson: stateJson({
      runs: [
        stageRunEntry({ stage: 'implement', seq: 1, attempt: 1 }),
        stageRunEntry({ stage: 'test', seq: 2, attempt: 1 }),
        { stage: 'test', attempt: 1, verdict: { status: 'fail', summary: '不合格', failures: [], commands: [], command_check: null } },
      ],
    }),
    stageLogs: [liveLog(3, 'implement', 2)],
  });
  const t = await track(viewOfSnap(snap, 5));
  assert.deepEqual([stop(t, 'implement').state, stop(t, 'implement').round], ['running', 2]);
  assert.deepEqual([stop(t, 'test').state, stop(t, 'test').fails, stop(t, 'test').healed], ['pending', 1, false]);
  assert.deepEqual(t.loops, [{ from: 'test', to: 'implement', count: 1 }]);
});

test('D0111-AC-06: パイプの判定も同じ：自分をやり直す判定は同じ段へ、前へ戻す判定は戻り先へ。落ちたことが無ければ差し戻しは無い', async () => {
  const self = await track(viewOfSnap(pipeSnapshot({ results: { a: ['fail', 'pass'], b: ['pass'] }, final: 'PASSED' })));
  assert.deepEqual(self.loops, [{ from: 'a', to: 'a', count: 1 }]);
  assert.deepEqual([stop(self, 'a').healed, stop(self, 'b').healed], [true, false]);
  const stages = [stageDef({ name: 'a' }), stageDef({ name: 'b', check: { on_fail: 'a', max_retries: 2 } })];
  const runs = [runEntry('a', 1), runEntry('b', 2), checkEntry({ stage: 'b', status: 'fail', attempt: 1 }), runEntry('a', 3), runEntry('b', 4), checkEntry({ stage: 'b', status: 'pass', attempt: 2 })];
  const back = await track(checkView(runs, { pipe: 'p', stages, final: 'PASSED' }));
  assert.deepEqual(back.loops, [{ from: 'b', to: 'a', count: 1 }]);
  assert.deepEqual((await track(sendBackView(0))).loops, []);
});

test('D0111-AC-24: 段が 1 つも分からない記録・記録なしでは、道のりを作らない（null）。stages の無い古い記録は、図と同じ 5 つの段になる', async () => {
  assert.equal(await buildTrack(checkView([], { pipe: 'p', stages: [] })), null);
  assert.equal(stopsOf(await track(checkView([runEntry('a', 1)], { pipe: 'p' }))).length, 5);
  assert.equal(await buildTrack(viewOfSnap(snapshot({ stateJson: null, artifacts: {} }))), null);
});

test('D0111-AC-24: 壊れた記録でも例外を出さない', async () => {
  for (const text of ['', '{', '[]', '{"runs": 3}', '{"stages": [1, null]}']) {
    await assert.doesNotReject(async () => void (await buildTrack(viewOfSnap(snapshot({ stateJson: text })))));
  }
});

test('D0111-AC-05: 終わった実行・前の実行に途中のログが残っていても、駅は「動いている」「確認待ち」にならない', async () => {
  const live = [liveLog(2, 'design')];
  const ended = viewOfSnap({ ...snapshot({ stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1 })], final: 'STOPPED_BY_HUMAN' }) }), stageLogs: live });
  assert.equal(stop(await track(ended), 'design').state, 'skipped');
  const old = viewAt({ ...runningSnapshot(), previous: true }, 40);
  assert.equal(stop(await track(old), 'design').state, 'skipped');
  assert.equal(stop(await track(viewAt({ ...waitingSnapshot(), previous: true }, 40)), 'requirements').state, 'done');
  assert.equal(stop(await track(viewAt(runningSnapshot(), 40)), 'design').state, 'running', '対照：今の実行なら動いている');
});
