// D0112：作業台に出す保存先が、入口（extension.ts）の決めた場所のまま画面に出るか。配線はソースの文字で確かめる（vscode は import できない）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderPipeEditorHtml } from './view/pipeEditorHtml.ts';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const EXTENSION = read('./extension.ts');
const WEBVIEW = read('./webview/pipeEditor.ts');

test('D0112-AC-04: 入口は、開いたときの知らせに保存先の場所を入れる（開いたパイプのフォルダ。新しいパイプは最初の置き場所）', () => {
  assert.match(EXTENSION, /type: 'load',[^\n]*\bplace: placeNow\(\)/);
  assert.match(EXTENSION, /const placeNow = \(\): string => savePlace\(ref\?\.dir \?\? dirs\[0\]!?, folderNow\(\), /);
});

test('D0112-AC-04: 作業台は、届いた場所をそのまま出し、置き場所の名前を自分で付けない', () => {
  assert.match(WEBVIEW, /\$\('pipe-path'\)\.textContent = st\.place;/);
  assert.match(WEBVIEW, /保存すると \$\{esc\(st\.place\)\} に、次のファイルを書きます/);
  assert.doesNotMatch(WEBVIEW, /pipes\/\$\{/, '「pipes/」を画面の側で決め打ちしている');
});

test('D0112-AC-05: 長い保存先は、上のバーでも「書き出し」でも折り返す', () => {
  const html = renderPipeEditorHtml({ nonce: 'n', scriptUri: 's.js', cspSource: '' });
  assert.match(html, /\.top \.path \{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/);
  assert.match(html, /\.note \{[^}]*overflow-wrap: anywhere;/);
});
