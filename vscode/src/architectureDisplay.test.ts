// 構造の検査（D0102）：拡張は VSCode の設定を書かない（WorkspaceConfiguration.update・ConfigurationTarget を使わない）。
// 足した部品（domain/runDisplay.ts・domain/retryTrace.ts・app/runDisplay.ts）は、vscode・node:・時計を読まない純粋な部品。
// 新しい検査は決定ごとの別ファイルに置く（architecture.test.ts には足さない。D0075）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findClockOrNode, withoutComments } from './test/sourceText.ts';

const SRC = path.dirname(fileURLToPath(import.meta.url));
interface SourceFile {
  rel: string;
  source: string;
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** 製品のコード（src/ の .test.ts と test/ を除く。入口 extension.ts は入る） */
function productFiles(): SourceFile[] {
  return listTsFiles(SRC)
    .map((file) => ({ rel: path.relative(SRC, file).split(path.sep).join('/'), source: readFileSync(file, 'utf8') }))
    .filter((f) => !f.rel.endsWith('.test.ts') && !f.rel.startsWith('test/'));
}

/** 設定を書く道：ConfigurationTarget を使うファイルと、selection.ts（workspaceState の選びを覚える口）以外の .update( の呼び出し。 */
export function configWriteUsers(files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  for (const { rel, source } of files) {
    const code = withoutComments(source);
    if (/\bConfigurationTarget\b/.test(code)) out.push(`${rel}: ConfigurationTarget`);
    if (rel !== 'app/selection.ts' && /\.update\s*\(/.test(code)) out.push(`${rel}: .update(`);
  }
  return out;
}

test('D0102-AC-23: 製品のコードに ConfigurationTarget が無く、.update( の呼び出しは app/selection.ts の 1 か所だけ（設定を書かない。今のまま通る。守る）', () => {
  const files = productFiles();
  assert.ok(files.some((f) => f.rel === 'extension.ts'), '入口も検査の対象に入っている');
  assert.deepEqual(configWriteUsers(files), []);
  const selection = files.find((f) => f.rel === 'app/selection.ts');
  assert.ok(selection !== undefined, 'app/selection.ts が対象に入っている');
  assert.equal((withoutComments(selection.source).match(/\.update\s*\(/g) ?? []).length, 1, 'selection.ts の .update( は 1 か所');
});

test('D0102-AC-23: 検査そのものが、設定を書く道（getConfiguration(SECTION).update(…)・ConfigurationTarget.Global）を見つけ、selection.ts の workspaceState の更新は見逃す（今のまま通る。守る）', () => {
  const found = configWriteUsers([
    { rel: 'extension.ts', source: "await vscode.workspace.getConfiguration(SECTION).update('runMotion', 'fill');" },
    { rel: 'app/runDisplay.ts', source: 'const t = vscode.ConfigurationTarget.Global;' },
    { rel: 'infra/x.ts', source: 'await config.update(key, value, target);' },
    { rel: 'app/selection.ts', source: "await store.update(MEMORY_KEY, { place, id });" },
    { rel: 'app/ok.ts', source: "// config.update(key) は書かない\nconst a = 1;" },
  ]);
  assert.deepEqual(found, ['extension.ts: .update(', 'app/runDisplay.ts: ConfigurationTarget', 'infra/x.ts: .update(']);
});

// ---- 足した部品が層の検査の対象に入り、vscode・node:・時計を読まない ----

const NEW_PARTS = ['domain/runDisplay.ts', 'domain/retryTrace.ts', 'app/runDisplay.ts'] as const;
const VSCODE_IMPORTS = [/from\s+['"]vscode['"]/, /import\(\s*['"]vscode['"]\s*\)/, /require\(\s*['"]vscode['"]\s*\)/];

for (const rel of NEW_PARTS) {
  test(`D0102-AC-23: ${rel} があり、層の検査の対象に入る（まだ作っていない）`, () => {
    assert.ok(existsSync(path.join(SRC, rel)), `${rel} が無い（まだ作っていない）`);
    assert.ok(productFiles().some((f) => f.rel === rel), `${rel} が製品のコードの一覧に入っている`);
  });

  test(`D0102-AC-23: ${rel} は vscode・node:・時計・乱数を読まない純粋な部品`, () => {
    assert.ok(existsSync(path.join(SRC, rel)), `${rel} が無い（まだ作っていない）`);
    const source = readFileSync(path.join(SRC, rel), 'utf8');
    assert.deepEqual(VSCODE_IMPORTS.filter((re) => re.test(source)).map(String), [], 'vscode を import しない');
    assert.deepEqual(findClockOrNode(source), [], 'node:・Date・乱数・performance.now を読まない');
  });
}
