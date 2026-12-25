// 入口の HTML（D0111）：見出し・タブ・状態ごとの行・段の数だけ区切った棒・「文書を読む」。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { plain } from '../test/displayFixtures.ts';
import { listView, row, sampleRows } from '../test/runListFixtures.ts';
import type { RunListView, RunRow } from '../domain/runList.ts';

const html = async (rows: RunRow[], stale: number | null = null): Promise<string> =>
  needFunction<(l: RunListView, s: number | null) => string>(await needModule(import.meta.url, './entryHtml.ts'), 'renderEntry', 'view/entryHtml.ts')(listView(rows), stale);
const items = (out: string): string[] => out.match(/<li data-entry="[\s\S]*?<\/li>/g) ?? [];

test('D0111-AC-16: 見出しは、待っている件数を言う', async () => {
  assert.match(plain(/<h1[\s\S]*?<\/h1>/.exec(await html(sampleRows()))![0]), /^2 件があなたの確認を待っています$/);
});

test('D0111-AC-17: 実行 1 つにつき 1 行。渡された並びのまま、確認待ち・動いている・終わったの見出しの下に入る', async () => {
  const rows = sampleRows();
  const out = await html(rows);
  assert.equal(items(out).length, rows.length);
  assert.deepEqual(items(out).map((i) => /data-open-run="([^"]*)"/.exec(i)?.[1]), rows.map((r) => r.key));
  assert.deepEqual([...out.matchAll(/<h2 class="entry-group-head">([^<]*)</g)].map((m) => m[1]), ['確認待ち', '動いている', '終わった']);
});

test('D0111-AC-17: 行には、名前・パイプ・ブランチ・別の worktree・前の実行・いまの状態が出る', async () => {
  const texts = items(await html(sampleRows())).map((i) => plain(i.replace(/<\/span>/g, ' ')));
  assert.match(texts[1]!, /CSV 出力を足す.*spec-qa・feat\/export-csv・別の worktree.*図を描くの確認待ち.*0:07/);
  assert.match(texts[2]!, /図を描くの 2 回目が動いている.*2:05/);
  assert.match(texts[7]!, /前の仕様.*前の実行.*合格・10\/16/);
});

test('D0111-AC-17: 進み具合の棒は段の数だけ区切れ、状態ごとに見た目が分かれ、言葉でも読める', async () => {
  const out = await html([row({ state: 'running', steps: ['done', 'done', 'running', 'pending', 'skipped'] })]);
  assert.deepEqual([...out.matchAll(/<span class="seg is-([a-z]+)">/g)].map((m) => m[1]), ['done', 'done', 'running', 'pending', 'skipped']);
  assert.match(out, /role="img" aria-label="5 つの段のうち 2 つが済み"/);
  assert.doesNotMatch(await html([row({ steps: undefined })]), /class="seg/, '段が分からない行には棒を出さない');
});

test('D0111-AC-18: 確認待ちの行だけに「文書を読む」が出る。承認・修正の依頼・中止のボタンは、入口には 1 つも無い', async () => {
  const out = await html(sampleRows());
  const list = items(out);
  assert.deepEqual(list.map((i) => /文書を読む/.test(i)), [true, true, false, false, false, false, false, false]);
  assert.doesNotMatch(out, /data-reply|承認|修正を依頼|実行を中止/);
});

test('D0111-AC-19: どの行も、押すとその実行を開く印（data-open-run）を持つ。押せるものはボタン', async () => {
  for (const i of items(await html(sampleRows()))) assert.match(i, /<button type="button"[^>]*data-open-run="[^"]+"/);
});

test('D0111-AC-17: 状態のタブに件数が出る（すべて・確認待ち・動いている・終わった）', async () => {
  const out = await html(sampleRows());
  assert.deepEqual([...out.matchAll(/data-list-tab="([a-z]+)"[^>]*>([^<]*)<span class="count">(\d+)<\/span>/g)].map((m) => [m[1], m[2], m[3]]), [
    ['all', 'すべて', '8'],
    ['waiting', '確認待ち', '2'],
    ['running', '動いている', '3'],
    ['done', '終わった', '3'],
  ]);
});

test('D0111-AC-16: 実行が 1 つも無くても出る', async () => {
  const out = await html([]);
  assert.match(plain(out), /動いている実行はありません/);
  assert.match(plain(out), /実行がありません/);
});

test('D0111-AC-25: 名前・パイプ・ブランチ・段・結果・目印の記号は、そのままの字で出る', async () => {
  const bad = '<img src=x onerror=alert(1)>"';
  const out = await html([row({ key: bad, session: bad, pipe: bad, branch: bad, stage: bad, state: 'waiting' }), row({ key: 'x', state: 'done', result: bad, updatedDate: bad })]);
  assert.doesNotMatch(out, /<img/);
  assert.doesNotMatch(out, /\sstyle=/);
});

test('D0111-AC-17: 動いている行のログが目安の時間動かないときは、更新なしの印の元が付く', async () => {
  const out = await html([row({ state: 'running', quietSec: 650 })], 600);
  assert.match(out, /data-quiet="650" data-stale-after="600"/);
  assert.match(out, /⚠ 更新なし/);
});
