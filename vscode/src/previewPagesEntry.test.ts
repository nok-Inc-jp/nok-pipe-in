// 確認用ページの素材（D0111）：入口から始まるページ（run-panel-entry-*）が、一覧の見本の木と同じ 7 つの実行で描かれていること。
// 画面そのもの（重なり・横スクロール・比）はブラウザで見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANEL_PAGES, WAITING_DIR, WAITING_SEC, buildRunsTree, panelKind, panelRunsPreviewHtml, previewClock, readRunsView, startOfLiveness } from '../scripts/previewPages.ts';
import { bootPanel, extractScript } from './test/fakeDom.ts';
import { withTempDir } from './test/tempDir.ts';

const page = (): Promise<string> =>
  withTempDir(async (dest) => {
    const { workspace } = await buildRunsTree(dest, { lastVerdictFails: true });
    const entries = await readRunsView(workspace, previewClock((await startOfLiveness(WAITING_DIR))!, WAITING_SEC));
    return panelRunsPreviewHtml(entries, 'dark', { start: 'entry' });
  });

test('D0111-AC-15: 確認用ページの一覧に、入口の明るい・暗いのページ（run-panel-entry-*）がある', () => {
  assert.deepEqual(PANEL_PAGES.filter(([n]) => n.startsWith('run-panel-entry-')).map(([n, t]) => [n, t]), [
    ['run-panel-entry-light', 'light'],
    ['run-panel-entry-dark', 'dark'],
  ]);
  assert.equal(panelKind('run-panel-entry-dark'), 'entry');
});

test('D0111-AC-15: 入口のページは、一覧の画面から始まる。確認待ち 2・動いている 2・終わった 3 の行がある', async () => {
  const html = await page();
  assert.match(html, /data-start="entry"/);
  const h = bootPanel(html);
  const groups = h.doc.querySelectorAll('section[data-entry-group]').map((s) => [s.getAttribute('data-entry-group'), s.querySelectorAll('li[data-entry]').length]);
  assert.deepEqual(groups, [['waiting', 2], ['running', 2], ['done', 3]]);
  assert.equal(h.doc.querySelector('[data-screen="entry"]')!.hidden, false);
  assert.equal(h.doc.querySelector('[data-screen="run"]')!.hidden, true);
  assert.ok(extractScript(html).length > 0);
});

test('D0111-AC-17: 不合格で終わった見本は、最後の検証も不合格になっていて、棒の最後の区切りが赤（結果と棒が食い違わない）', async () => {
  const h = bootPanel(await page());
  const row = h.doc.querySelectorAll('li[data-entry]').find((li) => h.text(li).includes('CSV 出力（1 回目）'))!;
  assert.match(h.text(row), /不合格/);
  assert.deepEqual(row.querySelectorAll('.seg').map((s) => s.classList.contains('is-failed')), [false, false, false, false, true]);
});

test('D0111-AC-18: 入口のページに、承認・修正の依頼・中止のボタンは無い（文書を開いた画面でだけ答える）', async () => {
  const html = await page();
  const entry = html.slice(html.indexOf('data-screen="entry"'), html.indexOf('data-screen="run"'));
  assert.doesNotMatch(entry, /data-reply=/);
  assert.match(entry, /文書を読む/);
});
