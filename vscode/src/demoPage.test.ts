// 触れるデモ（D0106）の入口のページの素材のテスト：scripts/demoPage.ts が、見本の記録（tests/fixtures/showcase/）から作るもの。
//   受け入れ基準のつながり（要件定義 → テスト設計 → 先に落とす → 検証）・段の並び・HTML（外から読み込まない・エスケープ）・載せる画面・Vercel の設定。
// 見た目と操作（AC-10〜13）は Playwright で見る。Vercel に置くこと（AC-14）は手で確かめる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PANEL_PAGES, SHOWCASE_DIR } from '../scripts/previewPages.ts';
import { needModule } from './test/needModule.ts';
import { withTempDir } from './test/tempDir.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

interface Trace {
  id: string;
  text: string;
  test: string;
  red: string;
  checks: { attempt: number; ok: boolean; detail: string }[];
}
interface Step {
  key: string;
  label: string;
  file: string;
  html: string;
  review: boolean;
  events: { kind: string; text: string }[];
}
interface Demo {
  request: string;
  steps: Step[];
  traces: Trace[];
}
interface DemoModule {
  readDemo(dir: string): Promise<Demo>;
  renderDemoPage(demo: Demo, logos: { light: string; dark: string }): string;
  SCREENS: readonly { key: string; label: string; note: string; light: string; dark: string }[];
}
const load = (): Promise<DemoModule> => needModule<DemoModule>(import.meta.url, '../scripts/demoPage.ts');
const LOGOS = { light: '<svg xmlns="http://www.w3.org/2000/svg"/>', dark: '<svg xmlns="http://www.w3.org/2000/svg"/>' };

/** 見本の記録を一時フォルダに写し、1 つのファイルを書き換えてから使う（tests/fixtures/ には書かない）。 */
async function withChanged<T>(file: string, change: (text: string) => string, run: (dir: string) => Promise<T>): Promise<T> {
  return withTempDir(async (tmp) => {
    const dir = path.join(tmp, 'showcase');
    await cp(SHOWCASE_DIR, dir, { recursive: true });
    const target = path.join(dir, file);
    const before = await readFile(target, 'utf8');
    const after = change(before);
    assert.notEqual(after, before, `${file} の書き換えが効いていない`);
    await writeFile(target, after, 'utf8');
    return run(dir);
  });
}

test('D0106-AC-01: 段は、要件メモのあとに state.json の stages の順で並び、人の確認がある段だけ review になる', async () => {
  const { readDemo } = await load();
  const demo = await readDemo(SHOWCASE_DIR);
  assert.equal(demo.request, 'ユーザー一覧に CSV 出力ボタンを追加したい');
  assert.deepEqual(demo.steps.map((s) => [s.key, s.label, s.file, s.review]), [
    ['input', '要件メモ', '00_input.md', false],
    ['requirements', '要件定義', '01_requirements.md', true],
    ['design', '設計', '02_design.md', true],
    ['red', 'テスト先行', '03_red_tests.md', true],
    ['implement', '実装', '04_implementation.md', false],
    ['test', '検証', '05_test_report.md', false],
  ]);
});

test('D0106-AC-02: 受け入れ基準ごとに、テスト設計・落ちた理由・回ごとの判定がつながる', async () => {
  const { readDemo } = await load();
  const { traces } = await readDemo(SHOWCASE_DIR);
  assert.deepEqual(traces.map((t) => [t.id, t.test, t.red]), [
    ['AC-01', 'tests/test_users_export.py::test_ac01_button_downloads_csv', '出力の入口がまだ無い（404）'],
    ['AC-02', 'tests/test_users_export.py::test_ac02_utf8_with_bom', '`export_users_csv` がまだ無い'],
    ['AC-03', 'tests/test_users_export.py::test_ac03_column_order', '`export_users_csv` がまだ無い'],
  ]);
  assert.match(traces[1]!.text, /^文字コードは UTF-8/);
  assert.deepEqual(traces.map((t) => t.checks.map((c) => c.ok)), [[true, true], [false, true], [true, true]]);
  assert.match(traces[1]!.checks[0]!.detail, /BOM が無く/);
});

test('D0106-AC-03: 設計書の対応表に無い受け入れ基準があれば、ID を言って止まる（つながりの切れたページを作らない）', async () => {
  const { readDemo } = await load();
  await withChanged('02_design.md', (t) => t.replace(/^\| AC-03 .*\n?/m, ''), async (dir) => {
    await assert.rejects(readDemo(dir), /AC-03.*02_design\.md/);
  });
});

test('D0106-AC-04: テスト先行の表に無い受け入れ基準があっても、ID を言って止まる', async () => {
  const { readDemo } = await load();
  await withChanged('03_red_tests.md', (t) => t.replace(/^\| AC-02 .*\n?/m, ''), async (dir) => {
    await assert.rejects(readDemo(dir), /AC-02.*03_red_tests\.md/);
  });
});

test('D0106-AC-05: 段で起きたこと（修正の依頼・承認・差し戻し・合格）が、記録の順で段に付く', async () => {
  const { readDemo } = await load();
  const { steps } = await readDemo(SHOWCASE_DIR);
  const kinds = Object.fromEntries(steps.map((s) => [s.key, s.events.map((e) => e.kind)]));
  assert.deepEqual(kinds, {
    input: [],
    requirements: ['done', 'revise', 'done', 'approved'],
    design: ['done', 'approved'],
    red: ['done', 'approved'],
    implement: ['done', 'done'],
    test: ['fail', 'pass'],
  });
  assert.match(steps[1]!.events[1]!.text, /AC-02 を『文字コード』と『列の順』に分けて/);
});

test('D0106-AC-06: ページは外から何も読み込まない（読み込む属性に外の URL が無く、CSP の既定が none）', async () => {
  const { readDemo, renderDemoPage } = await load();
  const html = renderDemoPage(await readDemo(SHOWCASE_DIR), LOGOS);
  assert.match(html, /^<!DOCTYPE html>\n<html lang="ja">/);
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.deepEqual(html.match(/(?:src|srcset|data-light|data-dark)="(?:https?:)?\/\/[^"]*"/g) ?? [], []);
  assert.doesNotMatch(html, /<link\b|@import|url\((?!["']?data:)/);
});

test('D0106-AC-07: 記録の中の HTML は文字のまま出る（段の成果物・受け入れ基準・起きたこと）', async () => {
  const { readDemo, renderDemoPage } = await load();
  const evil = '<img src=x onerror=alert(1)>';
  const cases: [string, (t: string) => string][] = [
    ['00_input.md', (t) => `${t}${evil}`],
    ['01_requirements.md', (t) => t.replace('文字コードは', `${evil}文字コードは`)],
    ['state.json', (t) => t.replace('AC-02 を『文字コード』と', `${evil}AC-02 を『文字コード』と`)],
  ];
  for (const [file, change] of cases) {
    const html = await withChanged(file, change, async (dir) => renderDemoPage(await readDemo(dir), LOGOS));
    assert.doesNotMatch(html, /<img src=x/, `${file} の HTML がそのまま出ている`);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/, `${file} の文字が消えている`);
  }
});

test('D0106-AC-08: 載せる画面は、どれも確認用のページにある名前で、明るい・暗いの組になっている', async () => {
  const { SCREENS } = await load();
  const preview = readFileSync(path.join(ROOT, 'vscode', 'scripts', 'preview.ts'), 'utf8');
  const themes = new Map<string, string>(PANEL_PAGES);
  for (const m of preview.matchAll(/^ {2}\['(pipe-editor-[a-z-]+)', .*'(light|dark)', (?:true|false)\],$/gm)) themes.set(m[1]!, m[2]!);
  assert.ok(SCREENS.length >= 3, '画面が 3 つ以上ある');
  for (const s of SCREENS) {
    assert.equal(themes.get(s.light), 'light', `${s.key} の明るいページ ${s.light}`);
    assert.equal(themes.get(s.dark), 'dark', `${s.key} の暗いページ ${s.dark}`);
  }
});

test('D0106-AC-09: Vercel の設定は、package.json にある台本を流し、台本が書く場所を配る', async () => {
  const vercel = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8').catch(() => assert.fail('vercel.json が無い（まだ作っていない）'))) as Record<string, unknown>;
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'vscode', 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  assert.equal(vercel.framework, null);
  assert.equal(vercel.installCommand, 'npm --prefix vscode ci');
  assert.equal(vercel.buildCommand, 'npm --prefix vscode run demo');
  assert.equal(vercel.outputDirectory, 'vscode/out/demo');
  assert.match(pkg.scripts.demo ?? '', /^npm run build && npm run preview && node .*scripts\/demo\.ts$/);
  const script = readFileSync(path.join(ROOT, 'vscode', 'scripts', 'demo.ts'), 'utf8');
  assert.match(script, /path\.join\(ROOT, 'out', 'demo'\)/);
});
