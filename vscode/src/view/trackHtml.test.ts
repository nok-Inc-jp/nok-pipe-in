// 道のりの HTML（D0111）：駅・印・確認の札・並列の枠・差し戻しの矢印・動き。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { checkEntry, checkSnapshot, checkView, runEntry, stageDef } from '../test/checkFixtures.ts';
import { attrOf, devSnapshot, plain, tagsWithClass, viewOfSnap } from '../test/displayFixtures.ts';
import type { Display } from '../test/displayFixtures.ts';
import { snapshot, stageRunEntry, stateJson } from '../test/fixtures.ts';
import { GROUP_STAGES, gStage, groupView, liveLog } from '../test/groupFixtures.ts';
import { clockAt, finishedView, runningSnapshot, runningView, viewAt, waitingView } from '../test/liveFixtures.ts';
import { buildPipelineView } from '../domain/pipelineView.ts';
import type { PipelineView } from '../domain/pipelineView.ts';

type Render = (view: PipelineView, display: Display, staleAfterSec: number | null) => string;
const html = async (view: PipelineView, display: Partial<Display> = {}, stale: number | null = null): Promise<string> =>
  needFunction<Render>(await needModule(import.meta.url, './trackHtml.ts'), 'renderTrack', 'view/trackHtml.ts')(view, { motion: 'train', retry: 'arrow', ...display }, stale);
/** 駅 1 つの li（枠の li は中に駅を持つので、駅の印 data-stop から次の駅・枠の終わりまで） */
const stopOf = (out: string, stage: string): string => {
  const at = out.indexOf(`data-stop="${stage}"`);
  assert.ok(at >= 0, `駅 ${stage} がある`);
  return out.slice(out.lastIndexOf('<li', at), out.indexOf('</li>', at));
};
const textOf = (out: string, stage: string): string => plain(stopOf(out, stage).replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<\/span>/g, ' '));

test('D0111-AC-01: 段ごとに駅が 1 つあり、名前・時間・費用が出る。まだの段は「まだ」', async () => {
  const out = await html(waitingView(40));
  assert.equal([...out.matchAll(/data-stop="/g)].length, 5);
  assert.match(textOf(out, 'requirements'), /要件定義.*\d+:\d\d・\$\d/);
  assert.match(textOf(out, 'design'), /設計.*まだ/);
});

test('D0111-AC-01: 動いている段は、経過が 1 秒ごとに増える（data-elapsed を持つ）', async () => {
  const running = stopOf(await html(runningView(83)), 'design');
  assert.match(running, /<span class="elapsed" data-elapsed="83">1:23<\/span>/);
  assert.doesNotMatch(stopOf(await html(runningView(83)), 'requirements'), /data-elapsed/);
});

test('D0111-AC-01: 費用が取れない段は、時間だけを出す', async () => {
  const view = viewOfSnap(snapshot({ stateJson: stateJson({ runs: [{ ...stageRunEntry({ stage: 'requirements', seq: 1, durationSec: 48 }), cost_usd: null }] }) }));
  assert.doesNotMatch(textOf(await html(view), 'requirements'), /NaN|null|undefined/);
});

test('D0111-AC-02: 状態は印の形でも分かれる：手・回る矢印・チェック・×・印なしの丸。読み上げの言葉も付く', async () => {
  const mark = (s: string): string | undefined => /class="tk-icon mk-([a-z]+)"/.exec(s)?.[1];
  const waiting = await html(waitingView(40));
  assert.deepEqual([mark(stopOf(waiting, 'requirements')), mark(stopOf(waiting, 'design'))], ['hand', undefined]);
  const running = await html(runningView(5));
  assert.deepEqual([mark(stopOf(running, 'requirements')), mark(stopOf(running, 'design'))], ['check', 'spin']);
  assert.equal(mark(stopOf(await html(viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' }))), 'test')), 'cross');
  assert.match(stopOf(waiting, 'requirements'), /<span class="sr-only">[^<]*確認待ち/);
  assert.match(stopOf(running, 'design'), /<span class="sr-only">[^<]*動いている/);
});

test('D0111-AC-03: 確認のある段の札は「確認」「確認待ち」「確認済み」。無い段には出ない', async () => {
  const chip = (s: string): string | undefined => /<span class="tk-chip[^"]*">([^<]*)<\/span>/.exec(s)?.[1];
  const waiting = await html(waitingView(40));
  assert.deepEqual(['requirements', 'design', 'red', 'implement', 'test'].map((s) => chip(stopOf(waiting, s))), ['確認待ち', '確認', '確認', undefined, undefined]);
  const approved = viewOfSnap(snapshot({ stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1 }), { stage: 'requirements', review: 'approved' }] }), stageLogs: [liveLog(2, 'design')] }));
  assert.equal(chip(stopOf(await html(approved), 'requirements')), '確認済み');
});

test('D0111-AC-04: 並列の枠は 1 つの枠の中に駅が並び、「同時に」と枠の名前の札が付く', async () => {
  const out = await html(groupView([runEntry('survey', 1)], { stageLogs: [liveLog(2, 'flow'), liveLog(3, 'klass')] }));
  const at = out.indexOf('data-frame="draw"');
  assert.ok(at > 0, '枠がある');
  const frame = out.slice(at, out.indexOf('</ol>', at));
  assert.match(plain(frame), /同時に・draw/);
  assert.match(frame, /data-stop="flow"[\s\S]*data-stop="klass"/);
  assert.doesNotMatch(frame, /data-stop="(survey|report)"/);
});

test('D0111-AC-05: 終わった実行で 1 度も流れていない段は「通らなかった」、終わるまでは「まだ」', async () => {
  const stages = ['a', 'b'].map((name) => stageDef({ name }));
  assert.match(textOf(await html(checkView([runEntry('a', 1)], { pipe: 'p', stages, final: 'PASSED' })), 'b'), /通らなかった/);
  const mid = textOf(await html(checkView([runEntry('a', 1)], { pipe: 'p', stages })), 'b');
  assert.match(mid, /まだ/);
  assert.doesNotMatch(mid, /通らなかった/);
});

test('D0111-AC-06: やり直した段は「N 回目」。arrow は、不合格の駅から戻り先の駅へ赤い点線の矢印が続く', async () => {
  const out = await html(finishedView());
  assert.match(textOf(out, 'implement'), /3 回目/);
  assert.match(stopOf(out, 'implement'), /class="tk-back is-head"/);
  assert.match(stopOf(out, 'test'), /class="tk-back is-tail"/);
  assert.doesNotMatch(stopOf(out, 'red'), /tk-back/);
  assert.doesNotMatch(out, /直して合格/);
  assert.match(plain(out), /検証から実装へ 2 回戻した/, '矢印の中身が、読み上げでも分かる');
});

test('D0111-AC-06: 間に段があるときは、矢印がその上を通る。自分をやり直す判定には、駅の上に小さい輪が付く', async () => {
  const stages = [stageDef({ name: 'a' }), stageDef({ name: 'b' }), stageDef({ name: 'c', check: { on_fail: 'a', max_retries: 2 } })];
  const runs = [runEntry('a', 1), runEntry('b', 2), runEntry('c', 3), checkEntry({ stage: 'c', status: 'fail', attempt: 1 }), runEntry('a', 4), runEntry('b', 5), runEntry('c', 6), checkEntry({ stage: 'c', status: 'pass', attempt: 2 })];
  const out = await html(checkView(runs, { pipe: 'p', stages, final: 'PASSED' }));
  assert.match(stopOf(out, 'b'), /class="tk-back is-mid"/);
  const self = [stageDef({ name: 'a', check: { on_fail: null, max_retries: 2 } }), stageDef({ name: 'b' })];
  const again = await html(checkView([runEntry('a', 1), checkEntry({ stage: 'a', status: 'fail', attempt: 1 }), runEntry('a', 2), checkEntry({ stage: 'a', status: 'pass', attempt: 2 })], { pipe: 'p', stages: self }));
  assert.match(stopOf(again, 'a'), /class="tk-back is-self"/);
});

test('D0111-AC-06: heal は、矢印の代わりに「N 回不合格、直して合格」と出る', async () => {
  const out = await html(finishedView(), { retry: 'heal' });
  assert.doesNotMatch(out, /tk-back/);
  assert.match(textOf(out, 'test'), /2 回不合格、直して合格/);
});

test('D0111-AC-07: train は、動いている駅へ向かう線の上に玉が 1 つ。fill は経過で満ちる線。none はどちらも無い', async () => {
  const train = await html(runningView(83));
  assert.equal(tagsWithClass(train, 'line', 'train').length, 1);
  assert.match(stopOf(train, 'requirements'), /class="train" data-train="design"/, '前の駅から出る線に載る');
  const fill = await html(runningView(83), { motion: 'fill' });
  const fills = tagsWithClass(fill, 'line', 'fill');
  assert.equal(fills.length, 1);
  assert.equal(attrOf(fills[0]!, 'data-fill'), '83');
  assert.equal(tagsWithClass(fill, 'line', 'train').length, 0);
  const none = await html(runningView(83), { motion: 'none' });
  assert.equal(tagsWithClass(none, 'line', 'train').length + tagsWithClass(none, 'line', 'fill').length, 0);
});

test('D0111-AC-07: 動いている段が無ければ玉は無い。枠の中で同時に動いていても、玉は枠へ向かう線の 1 つだけ', async () => {
  assert.equal(tagsWithClass(await html(waitingView(5)), 'line', 'train').length, 0);
  assert.equal(tagsWithClass(await html(finishedView()), 'line', 'train').length, 0);
  const out = await html(buildPipelineView(checkSnapshot([runEntry('survey', 1)], { pipe: 'p', stages: GROUP_STAGES, stageLogs: [liveLog(2, 'flow'), liveLog(3, 'klass')] }), clockAt(5)));
  const trains = tagsWithClass(out, 'line', 'train');
  assert.equal(trains.length, 1);
  assert.equal(attrOf(trains[0]!, 'data-train'), 'draw');
});

test('D0111-AC-24: 段が分からない記録では、道のりの要素を出さない（空の文字）', async () => {
  assert.equal(await html(viewOfSnap(snapshot({ stateJson: null, artifacts: {} }))), '');
});

test('D0111-AC-25: 段の表示名・枠の名前に入った記号は、そのままの字で出る。style 属性は書かない', async () => {
  const bad = '<img src=x onerror=alert(1)>"\'&';
  const out = await html(groupView([runEntry('survey', 1)], { stages: [gStage('survey', undefined, { label: bad }), gStage('flow', bad), gStage('klass', bad), gStage('report')] }));
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(out, /\sstyle=/);
});

test('D0111-AC-01: ログが目安の時間動かない段には、更新なしの印の元が付く（D0021 と同じ）', async () => {
  const view = runningView(700);
  view.nodes.find((n) => n.id === 'design')!.quietSec = 650;
  const s = stopOf(await html(view, {}, 600), 'design');
  assert.match(s, /data-quiet="650" data-stale-after="600"/);
  assert.match(s, /⚠ 更新なし/);
});

test('D0111-AC-07: 始まりの時刻が読めない古い記録では、図と同じく玉も満ちる線も出さない', async () => {
  const old = viewAt(runningSnapshot({ omitAt: true }), 83);
  for (const motion of ['train', 'fill'] as const) assert.doesNotMatch(await html(old, { motion }), /class="(train|fill)/, motion);
  assert.match(await html(viewAt(runningSnapshot(), 83)), /class="train"/, '対照：時刻が読めれば出る');
});
