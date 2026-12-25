// 確認用ページの素材（D0102-AC-26・27・28。画面そのものは Playwright で見る。手順は docs/pipeline/03_red_tests.md の「画面の確認の手順」）。
// ここで確かめるのは、見る前の素材：ページの一覧に 5 つ足されていること、ページ側が決めた設定（train・fill・none・heal）で描かれていること。
// 仮定（設計の 8 節に名前が無い所）：previewPages.ts に displaySampleKind(page)（設定の種類か null）と
// displayPageHtml(dest, kind, theme)（見本の記録を一時フォルダ dest に書いて読み、ページの HTML を返す）を足す。名前が違えば、実装の段で合わせる。
// 新しい関数は動的 import で読み、まだ無いことを理由に落とす。見本の記録は一時フォルダの中にだけ作る（tests/fixtures/ には書かない）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANEL_PAGES } from '../scripts/previewPages.ts';
import type { Theme } from '../scripts/previewPages.ts';
import { needFunction, needModule } from './test/needModule.ts';
import { withTempDir } from './test/tempDir.ts';

type Kind = 'train' | 'fill' | 'none' | 'heal';
const PAGES: readonly [string, Kind, Theme][] = [
  ['run-panel-display-train-light', 'train', 'light'],
  ['run-panel-display-train-dark', 'train', 'dark'],
  ['run-panel-display-fill-dark', 'fill', 'dark'],
  ['run-panel-display-none-dark', 'none', 'dark'],
  ['run-panel-display-heal-light', 'heal', 'light'],
  ['run-panel-display-heal-dark', 'heal', 'dark'],
];

interface Pages {
  displaySampleKind: (page: string) => Kind | null;
  displayPageHtml: (dest: string, kind: Kind, theme: Theme) => Promise<string>;
}
async function load(): Promise<Pages> {
  const mod = await needModule<Record<string, unknown>>(import.meta.url, '../scripts/previewPages.ts');
  return {
    displaySampleKind: needFunction(mod, 'displaySampleKind', 'scripts/previewPages.ts'),
    displayPageHtml: needFunction(mod, 'displayPageHtml', 'scripts/previewPages.ts'),
  };
}
const pageHtml = async (kind: Kind, theme: Theme): Promise<string> => {
  const { displayPageHtml } = await load();
  return withTempDir((dest) => displayPageHtml(dest, kind, theme));
};
const count = (html: string, re: RegExp): number => (html.match(re) ?? []).length;

test('D0102-AC-26: PANEL_PAGES に表示の設定の見本のページ 6 つ（train の明暗・fill の暗・none の暗・heal の明暗）が足されている', () => {
  for (const [page, , theme] of PAGES) assert.ok(PANEL_PAGES.some(([p, t]) => p === page && t === theme), `${page} が一覧に無い（まだ足していない）`);
});

test('D0102-AC-26: ページの名前から設定の種類が決まる（display の名前だけ。ほかのページは null）', async () => {
  const { displaySampleKind } = await load();
  for (const [page, kind] of PAGES) assert.equal(displaySampleKind(page), kind, page);
  for (const other of ['run-panel-running-dark', 'run-panel-group-running-light', 'run-panel-reply-runs-dark']) assert.equal(displaySampleKind(other), null, other);
});

test('D0102-AC-26: train のページ：図が train で、玉が 1 つ（動いている段へ入る線の上）、「動きを止める」のボタンがあり、並列の枠で 3 段が動いている実行も一覧にある', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const html = await pageHtml('train', theme);
    assert.match(html, /<svg class="flow"[^>]* data-motion="train"/);
    // D0111 で直した：玉は図と道のりに 1 つずつ。同時に動くのは、見えているほうだけ
    const at = html.indexOf('data-detail-panel="diagram"');
    assert.equal(count(html.slice(at), /<line class="train"/g), 1, '玉は図の中に 1 つ');
    assert.equal(count(html.slice(0, at), /<line class="train"/g), 1, '道のりの上に 1 つ');
    assert.match(html, /data-motion-stop[^>]*aria-pressed="false">動きを止める</);
    assert.ok(count(html, /<button[^>]*data-run="/g) >= 2, '一覧に実行が 2 つ以上（動いている段の実行と、並列の枠で 3 段が動いている実行）');
  }
});

test('D0102-AC-28: fill のページ：図が fill で、動いている段へ入る線が途中まで塗られている（is-run で、塗りは 100 より短い）', async () => {
  const html = await pageHtml('fill', 'dark');
  assert.match(html, /<svg class="flow"[^>]* data-motion="fill"/);
  const run = /<line class="fill is-run"[^>]*stroke-dasharray="([\d.]+) 100"/.exec(html);
  assert.ok(run !== null, '塗り進めの線がある（まだ無い）');
  assert.ok(Number(run[1]) > 0 && Number(run[1]) < 100, `途中まで（${run[1]}）`);
  assert.equal(count(html, /<line class="train"/g), 0, '玉は無い');
});

test('D0102-AC-28: none のページ：図が none で、玉・塗り・光の面が無く、「動いている」と経過の文字があり、止めるボタンが無い', async () => {
  const html = await pageHtml('none', 'dark');
  assert.match(html, /<svg class="flow"[^>]* data-motion="none"/);
  assert.equal(count(html, /<line class="train"|<line class="fill|<rect class="glow"/g), 0);
  assert.match(html, /● 動いている/);
  assert.match(html, /経過 <tspan class="elapsed"/);
  assert.doesNotMatch(html, /data-motion-stop/);
});

test('D0102-AC-27: heal のページ：判定の節に赤の点線の外枠と「1回失敗 → やり直しで合格」があり、一覧の行にも跡の文（D0111 から「1 回不合格、直して合格」）がある。不合格で終わった実行の行もある', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const html = await pageHtml('heal', theme);
    assert.ok(count(html, /<rect class="heal-ring"/g) >= 1, '外枠（まだ無い）');
    assert.match(html, /<text class="heal-word"[^>]*>1回失敗 → やり直しで合格<\/text>/);
    assert.match(html, /<span class="run-sub">1 回不合格、直して合格<\/span>/, '一覧の行の跡');
    assert.match(html, /<span class="run-sub">検証で不合格<\/span>/, '不合格で終わった行の跡');
    assert.match(html, /class="loop is-heal"|class="loop is-hot is-heal"/, '戻る矢印が is-heal');
    assert.match(html, /やり直し \d回/);
  }
});

test('D0102-AC-26: どのページも、見本の記録は一時フォルダに作り、悪い名前・手元の絶対パスを載せない', async () => {
  for (const [, kind, theme] of PAGES) {
    const html = await pageHtml(kind, theme);
    assert.doesNotMatch(html, /\/home\/|\/Users\/|[A-Za-z]:\\\\Users|onerror=/, `${kind} ${theme}`);
  }
});
