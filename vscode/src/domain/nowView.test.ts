// 「いま」の中身（D0111・純粋）：実行の状態で変わる見出し・文書・理由・いましていること。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { checkEntry, checkView, runEntry, stageDef } from '../test/checkFixtures.ts';
import { devSnapshot, viewOfSnap } from '../test/displayFixtures.ts';
import { assistantText, assistantTool, logText, promptLine, snapshot, stageRunEntry, stateJson } from '../test/fixtures.ts';
import { GROUP_STAGES_4, groupView, liveLog } from '../test/groupFixtures.ts';
import { BASE_AT, clockAt, runningSnapshot, runningView, viewAt, waitingSnapshot, waitingView } from '../test/liveFixtures.ts';
import { failVerdict, reviseEntry } from '../test/reasonFixtures.ts';
import { buildPipelineView } from './pipelineView.ts';
import type { PipelineView } from './pipelineView.ts';
import type { NowView } from './nowView.ts';

const MOD = 'domain/nowView.ts';
const load = (): Promise<unknown> => needModule(import.meta.url, './nowView.ts');
const now = async (view: PipelineView): Promise<NowView> => needFunction<(v: PipelineView) => NowView>(await load(), 'buildNow', MOD)(view);
const kinds = async <K extends NowView['kind']>(view: PipelineView, kind: K): Promise<Extract<NowView, { kind: K }>> => {
  const n = await now(view);
  assert.equal(n.kind, kind);
  return n as Extract<NowView, { kind: K }>;
};
const retrying = (tools: string[] = []): PipelineView =>
  buildPipelineView(
    snapshot({
      stateJson: stateJson({
        runs: [
          stageRunEntry({ stage: 'implement', seq: 1, attempt: 1 }),
          stageRunEntry({ stage: 'test', seq: 2, attempt: 1 }),
          failVerdict({ attempt: 1, summary: 'AC-02 が不合格', failures: [{ criterion: 'AC-02', detail: '先頭に BOM が無い' }] }),
        ],
      }),
      stageLogs: [{ fileName: '03_implement_2.jsonl', text: logText([promptLine('implement', BASE_AT), ...tools]) }],
    }),
    clockAt(83),
  );

test('D0111-AC-09: 確認待ちなら、段の名前と、確かめる文書のファイル名を持つ', async () => {
  const n = await kinds(waitingView(40), 'review');
  assert.equal(n.label, '要件定義');
  assert.equal(n.doc, '01_requirements.md');
});

test('D0111-AC-10: 承認のボタンの文字は、開発フローなら次の段の名前が入る', async () => {
  assert.equal((await kinds(waitingView(40), 'review')).approve, '承認して設計へ進む');
});

test('D0111-AC-10: パイプは次の段が記録から決まらないので「承認して次へ進む」。最後の段なら「承認して終える」', async () => {
  const label = needFunction<(v: PipelineView, stage: string) => string>(await load(), 'approveLabel', MOD);
  const stages = ['a', 'b'].map((name) => stageDef({ name, review: true }));
  const view = checkView([runEntry('a', 1)], { pipe: 'p', stages });
  assert.equal(label(view, 'a'), '承認して次へ進む');
  assert.equal(label(view, 'b'), '承認して終える');
});

test('D0111-AC-12: 動いているなら、段の名前と何回目か。1 回目には理由が無い', async () => {
  const n = await kinds(runningView(5), 'running');
  assert.deepEqual(n.stages.map((s) => [s.label, s.round]), [['設計', 1]]);
  assert.equal(n.reason, null);
});

test('D0111-AC-12: ログの道具は、読む・書く・直す・探す・コマンドの言葉と、相手の名前になる。知らない道具は名前のまま', async () => {
  const tools = [
    assistantTool('Read', { file_path: 'src/a.py' }, '1'),
    assistantTool('Write', { file_path: 'src/b.py' }, '2'),
    assistantTool('Edit', { file_path: 'src/c.py' }, '3'),
    assistantTool('MultiEdit', { file_path: 'src/d.py' }, '4'),
    assistantTool('Grep', { pattern: 'def x' }, '5'),
    assistantTool('Glob', { pattern: '**/*.py' }, '6'),
    assistantTool('Bash', { command: 'pytest -q' }, '7'),
    assistantTool('WebFetch', { url: 'x' }, '8'),
  ];
  const n = await kinds(retrying(tools), 'running');
  assert.deepEqual(n.stages[0]!.lines.map((l) => [l.verb, l.text]), [
    ['読む', 'src/a.py'],
    ['書く', 'src/b.py'],
    ['直す', 'src/c.py'],
    ['直す', 'src/d.py'],
    ['探す', 'def x'],
    ['探す', '**/*.py'],
    ['コマンド', 'pytest -q'],
    ['道具', 'WebFetch'],
  ]);
});

test('D0111-AC-12: 出すのは新しいほうの 8 行まで（古い順に並べ、いちばん下が最新）。話した文は行に入れない', async () => {
  const tools = Array.from({ length: 12 }, (_, i) => assistantTool('Read', { file_path: `f${i}` }, String(i)));
  const n = await kinds(retrying([...tools, assistantText('考えています')]), 'running');
  assert.deepEqual(n.stages[0]!.lines.map((l) => l.text), ['f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11']);
});

test('D0111-AC-12: 2 回目からは、直前の不合格の理由（検証の指摘）が付く', async () => {
  const n = await kinds(retrying(), 'running');
  assert.equal(n.stages[0]!.round, 2);
  assert.ok(n.reason);
  assert.equal(n.reason.title, '検証の指摘');
  assert.deepEqual(n.reason.lines, ['AC-02 が不合格', 'AC-02：先頭に BOM が無い']);
});

test('D0111-AC-12: パイプの判定のやり直しと、人の修正の依頼も、理由として付く', async () => {
  const stages = [stageDef({ name: 'a', check: { on_fail: null, max_retries: 2 } }), stageDef({ name: 'b' })];
  const check = await kinds(checkView([runEntry('a', 1), checkEntry({ stage: 'a', status: 'fail', attempt: 1 })], { pipe: 'p', stages, stageLogs: [liveLog(2, 'a', 2)] }), 'running');
  assert.equal(check.reason?.title, '判定の指摘');
  const revise = buildPipelineView(
    snapshot({ stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1 }), reviseEntry('requirements', '列を足して')] }), stageLogs: [liveLog(2, 'requirements')] }),
    clockAt(1),
  );
  assert.deepEqual((await kinds(revise, 'running')).reason, { title: '修正の依頼', lines: ['列を足して'] });
});

test('D0111-AC-12: 並列の枠で同時に動いているときは、動いている段を全部、段ごとの行つきで持つ', async () => {
  const n = await kinds(groupView([runEntry('survey', 1)], { stages: GROUP_STAGES_4, stageLogs: [liveLog(2, 'a'), liveLog(3, 'c')] }), 'running');
  assert.deepEqual(n.stages.map((s) => s.label), ['aの段', 'cの段']);
});

test('D0111-AC-13: 終わったなら、結果の言葉と、最後の文書を持つ。不合格なら理由も付く', async () => {
  const pass = devSnapshot({ fails: 1, final: 'PASSED' });
  pass.artifacts['05_test_report.md'] = '合格しました';
  const ok = await kinds(viewOfSnap(pass), 'done');
  assert.deepEqual([ok.word, ok.ok, ok.doc, ok.reason], ['合格', true, '05_test_report.md', null]);
  const ng = await kinds(viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' })), 'done');
  assert.deepEqual([ng.word, ng.ok, ng.reason?.title], ['不合格', false, '検証の指摘']);
});

test('D0111-AC-09: 段の合間（動いていない・確認待ちでもない・終わってもいない）は、次を待っている。最後の文書を持つ', async () => {
  const snap = snapshot({ stateJson: stateJson({ runs: [stageRunEntry({ stage: 'requirements', seq: 1 })] }), artifacts: { '00_input.md': 'メモ', '01_requirements.md': '# 要件' } });
  const n = await kinds(viewOfSnap(snap), 'idle');
  assert.equal(n.doc, '01_requirements.md');
});

test('D0111-AC-13: 前の実行（保管された記録）は、途中で終わっていても「確かめてください」「進めています」と言わない', async () => {
  for (const make of [waitingSnapshot, runningSnapshot]) {
    const n = await kinds(viewAt({ ...make(), previous: true }, 40), 'done');
    assert.equal(n.word, '途中で終わった');
    assert.equal(n.ok, false);
  }
});

test('D0111-AC-09: 記録の文書の名前が成果物の一覧に無いときは、別の文書を代わりに見せない（読んだつもりで承認しないため）', async () => {
  const view = waitingView(40);
  view.pendingReview = { ...view.pendingReview!, doc: 'docs/pipeline/../../secret.md' };
  assert.equal((await kinds(view, 'review')).doc, null);
  view.pendingReview = { ...view.pendingReview!, doc: '' };
  assert.equal((await kinds(view, 'review')).doc, '01_requirements.md', '名前の無い記録は、その段の文書');
});
