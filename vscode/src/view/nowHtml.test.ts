// タブ「いま」の HTML（D0111）：確認する文書と返事のボタン・していること・結果・かかった時間。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { checkView, runEntry, stageDef } from '../test/checkFixtures.ts';
import { devSnapshot, plain, viewOfSnap } from '../test/displayFixtures.ts';
import { assistantTool, logText, promptLine, snapshot, stageRunEntry, stateJson } from '../test/fixtures.ts';
import { BASE_AT, clockAt, loopSnapshot, runningView, viewAt, waitingSnapshot, waitingView } from '../test/liveFixtures.ts';
import { replySnapshot } from '../test/replyFixtures.ts';
import { failVerdict } from '../test/reasonFixtures.ts';
import { buildPipelineView } from '../domain/pipelineView.ts';
import type { PipelineView } from '../domain/pipelineView.ts';
import type { ReplyView } from '../domain/replyWait.ts';

const html = async (view: PipelineView): Promise<string> => needFunction<(v: PipelineView) => string>(await needModule(import.meta.url, './nowHtml.ts'), 'renderNow', 'view/nowHtml.ts')(view);
const title = (out: string): string => plain(/<h2 class="now-title"[^>]*>([\s\S]*?)<\/h2>/.exec(out)?.[1] ?? '');
const REPLY: ReplyView = { stage: 'requirements', label: '要件定義', id: 'id-1', doc: '01_requirements.md', waitingSec: 40, sent: false, stalled: false };
/** 文書のある確認待ち。reply を渡すと、返事を受け付けている確認になる */
function review(doc: string, reply: ReplyView | null = REPLY): PipelineView {
  const view = waitingView(40);
  const entry = view.artifacts.find((a) => a.name === '01_requirements.md')!;
  Object.assign(entry, { ready: true, text: doc, cut: false });
  view.reply = reply;
  return view;
}

test('D0111-AC-09: 確認待ちは、見出しが「（段の名前）の文書を確かめてください」で、文書の中身がそのまま読める', async () => {
  const out = await html(review('# 目的\n\n一覧を CSV で取り出す。'));
  assert.equal(title(out), '要件定義の文書を確かめてください');
  assert.match(out, /<div class="md">[\s\S]*目的[\s\S]*一覧を CSV で取り出す。/);
  assert.match(out, /<button[^>]*data-artifact="01_requirements\.md"[^>]*>エディタで開く<\/button>/);
});

test('D0111-AC-09: 文書がまだ読めないときは、そのことを言い、開くボタンは出さない', async () => {
  const view = waitingView(40);
  for (const a of view.artifacts) Object.assign(a, { ready: false, text: '' });
  const out = await html(view);
  assert.equal(title(out), '要件定義の文書を確かめてください');
  assert.match(plain(out), /文書がまだ読めません/);
  assert.doesNotMatch(out, /data-artifact=/);
});

test('D0111-AC-10: 返事を受け付けている確認は、文書の枠の外に 3 つのボタンが出る', async () => {
  const out = await html(review('# a'));
  const label = (kind: string): string | undefined => new RegExp(`<button[^>]*data-reply="${kind}"[^>]*>([^<]*)</button>`).exec(out)?.[1];
  assert.deepEqual([label('approve'), label('revise-open'), label('quit-open')], ['承認して設計へ進む', '修正を依頼', '実行を中止']);
  const doc = out.slice(out.indexOf('class="now-doc"'), out.indexOf('class="now-actions"'));
  assert.ok(out.indexOf('class="now-actions"') > out.indexOf('class="now-doc"'), 'ボタンは文書のあと');
  assert.doesNotMatch(doc, /data-reply=/, 'スクロールする文書の枠の中には置かない');
});

test('D0111-AC-10: パイプの確認は「承認して次へ進む」、最後の段は「承認して終える」', async () => {
  const stages = ['a', 'b'].map((name) => stageDef({ name, review: true }));
  const at = async (stage: string, runs: object[]): Promise<string> => {
    const view = checkView(runs, { pipe: 'p', stages });
    view.reply = { ...REPLY, stage, label: stage, doc: `${stage}.md` };
    return html(view);
  };
  assert.match(await at('a', [runEntry('a', 1)]), />承認して次へ進む</);
  assert.match(await at('b', [runEntry('a', 1), runEntry('b', 2)]), />承認して終える</);
});

test('D0111-AC-11: ボタンで返せない確認は、今と同じ答え方の案内になる', async () => {
  const guide = async (p: Partial<PipelineView>): Promise<string> => {
    const view = review('# a', null);
    Object.assign(view, p);
    const out = await html(view);
    assert.doesNotMatch(out, /data-reply=/);
    return plain(out);
  };
  assert.match(await guide({ hasDriver: false, chatPipe: null }), /pipe-in --review approve/);
  assert.match(await guide({ hasDriver: true, chatPipe: null }), /python -m pipe_in record review requirements approved/);
  assert.match(await guide({ hasDriver: true, chatPipe: 'survey' }), /pipe-in-gen chat review --pipe survey approved/);
});

const retrying = (tools: string[]): PipelineView =>
  buildPipelineView(
    snapshot({
      stateJson: stateJson({
        runs: [
          stageRunEntry({ stage: 'implement', seq: 1, attempt: 1 }),
          stageRunEntry({ stage: 'test', seq: 2, attempt: 1 }),
          failVerdict({ attempt: 1, summary: 'AC-02 が不合格', failures: [{ criterion: 'AC-02', detail: '<b>BOM</b> が無い' }] }),
        ],
      }),
      stageLogs: [{ fileName: '03_implement_2.jsonl', text: logText([promptLine('implement', BASE_AT), ...tools]) }],
    }),
    clockAt(83),
  );

test('D0111-AC-12: 動いているなら、見出しが「（段の名前）を進めています」。2 回目からは回数と、直前の不合格の理由が上に出る', async () => {
  assert.equal(title(await html(runningView(5))), '設計を進めています');
  const out = await html(retrying([assistantTool('Edit', { file_path: 'src/export.py' }, '1'), assistantTool('Bash', { command: 'pytest -q' }, '2')]));
  assert.equal(title(out), '実装の 2 回目を進めています');
  assert.match(plain(out), /検証の指摘：AC-02 が不合格/);
  assert.ok(out.indexOf('now-reason') < out.indexOf('now-lines'), '理由が、していることの上');
  assert.match(out, /<span class="now-verb">直す<\/span><span class="now-text">src\/export\.py<\/span>/);
  assert.match(out, /<span class="now-verb">コマンド<\/span><span class="now-text">pytest -q<\/span>/);
});

test('D0111-AC-12: まだ何もしていない段は、そのことを言う', async () => {
  assert.match(plain(await html(retrying([]))), /まだ動きの記録がありません/);
});

test('D0111-AC-13: 終わったなら、結果と、最後の文書の中身が出る', async () => {
  const snap = devSnapshot({ fails: 0, final: 'PASSED' });
  snap.artifacts['05_test_report.md'] = '全部通りました';
  const out = await html(viewOfSnap(snap));
  assert.equal(title(out), '結果：合格');
  assert.match(out, /全部通りました/);
  assert.equal(title(await html(viewOfSnap(devSnapshot({ fails: 1, final: 'TEST_FAILED' })))), '結果：不合格');
  assert.equal(title(await html(viewOfSnap(devSnapshot({ fails: 0, final: 'STOPPED_BY_HUMAN' })))), '結果：中止');
});

test('D0111-AC-14: かかった時間は、名前と時間が棒の上に出る（字は棒の svg の外）。待っている行は数え上げる', async () => {
  const out = await html(review('# a'));
  const side = out.slice(out.indexOf('class="now-side"'));
  assert.match(plain(side), /かかった時間.*要件定義.*あなたの確認.*待っています/);
  for (const svg of side.match(/<svg[\s\S]*?<\/svg>/g) ?? []) assert.doesNotMatch(svg, /<text/);
  assert.match(side, /class="bar is-wait is-live"[\s\S]*?data-elapsed="\d+"/);
  for (const m of side.matchAll(/class="bar-fill" x="([\d.]+)%" width="([\d.]+)%"/g)) {
    assert.ok(Number(m[1]) >= 0 && Number(m[1]) + Number(m[2]) <= 100.01 && Number(m[2]) > 0, m[0]);
  }
});

test('D0111-AC-25: 文書・理由・ログの行・段の名前の記号は、そのままの字で出る。style 属性は書かない', async () => {
  const bad = '<img src=x onerror=alert(1)>';
  const doc = await html(review(`# ${bad}\n\n<script>alert(1)</script>`));
  assert.doesNotMatch(doc, /<img|<script/);
  const run = await html(retrying([assistantTool('Read', { file_path: bad }, '1')]));
  assert.doesNotMatch(run, /<img|<b>/);
  assert.match(run, /&lt;b&gt;BOM&lt;\/b&gt;/);
  assert.doesNotMatch(doc + run, /\sstyle=/);
});

test('D0111-AC-28: 終わった実行・動いている実行には、返事のボタンが出ない', async () => {
  for (const view of [viewOfSnap(devSnapshot({ fails: 0, final: 'PASSED' })), runningView(5)]) {
    view.reply = REPLY;
    assert.doesNotMatch(await html(view), /data-reply=/);
  }
});

test('D0111-AC-10: いつから待っているかが読めない古い記録では、「かかった時間」を数え上げない（止まった時間を出す）', async () => {
  const out = await html(viewAt(waitingSnapshot({ omitSince: true }), 40));
  assert.match(out, /class="bar is-wait is-live"/);
  assert.doesNotMatch(out, /data-elapsed/);
});

test('D0111-AC-14: 待っている・動いている棒の時間は、見出しの札や道のりと同じ秒を出す（記録の時刻がずれていても、画面の中で食い違わない）', async () => {
  assert.match(await html(waitingView(40)), /class="bar is-wait is-live"[\s\S]*?data-elapsed="40">0:40</);
  assert.match(await html(runningView(83)), /class="bar is-run is-live"[\s\S]*?data-elapsed="83">1:23</);
});

test('D0111-AC-14: やり直しの回（表示名に回数が付く）の棒も、数え上げる', async () => {
  const out = await html(viewAt(loopSnapshot({ sendBack: 1, running: true }), 83));
  assert.match(out, /class="bar is-run is-live"><span class="bar-name">検証 2 回目<[\s\S]*?data-elapsed="83">1:23</);
});

test('D0111-AC-14: 返事を受け付けている確認でも、待っている時間の棒が出て、数え上げる', async () => {
  assert.match(await html(viewAt({ ...replySnapshot(), stageLogs: waitingSnapshot().stageLogs }, 40)), /class="bar is-wait is-live"><span class="bar-name">あなたの確認<[\s\S]*?data-elapsed="40">0:40</);
});
