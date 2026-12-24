// 作業台で、プラグが差さった瞬間の押し込みの動き（.plug-in.snap）の配線（D0108）。
// パネルのスクリプトは DOM を要るので、ソースを文字で読んで、呼び出しの形・順を確かめる（pipeEditorRun.test.ts と同じ作り）。
// 実際に動きが出るかは、確認用のページをブラウザで動かして見る（D0108-AC-03）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { functionBody, withoutComments } from '../test/sourceText.ts';

const CODE = withoutComments(readFileSync(new URL('./pipeEditor.ts', import.meta.url), 'utf8'));

/** 離したときの、新しく引いたケーブルの枝（if (a.type === 'link') { … return; }） */
function releaseOfLink(code: string): string {
  const from = code.indexOf("if (a.type === 'link') {\n    const to = dropAt(");
  assert.ok(from >= 0, '新しく引いたケーブルを離したときの枝がある');
  return code.slice(from, code.indexOf('return;', from));
}

test('D0108-AC-01: 新しく引いたケーブルが差さったら、差した先を st.snapped に入れてから描き直し、描いたら空に戻す', () => {
  const body = releaseOfLink(CODE);
  const set = body.search(/st\.snapped = \{ from: a\.from, to \}/);
  const draw = body.indexOf('render();');
  const clear = body.indexOf('st.snapped = null;');
  assert.ok(set >= 0, '差した先を st.snapped に入れる');
  assert.ok(set < draw, '描き直す前に入れる');
  assert.ok(draw < clear, '描いたあとで空に戻す（次の描き直しで、もう一度動かないように）');
});

test('D0108-AC-02: 押し込みの動きは、link が差さったと答えたときだけ。何も無い所で離したときは入れない', () => {
  const body = releaseOfLink(CODE);
  assert.match(body, /if \(!to\) toast\([^\n]*\);\n\s*else if \(link\(a\.from, to\)\) st\.snapped = /);
  assert.equal(body.split('st.snapped = {').length - 1, 1, '入れる所は 1 つだけ');
});

test('D0108-AC-02: link は差さったかどうかを返す：断る道はどれも false、つなぎを書き換えて知らせたあとだけ true', () => {
  assert.match(CODE, /function link\(from: string, to: string\): boolean \{/);
  const body = functionBody(CODE, 'link') ?? '';
  const refusals = [...body.matchAll(/toast\('[^']*'\); return( \w+)?;/g)].map((m) => m[1]);
  assert.ok(refusals.length >= 5, `断る道が ${refusals.length} しか見つからない`);
  assert.deepEqual([...new Set(refusals)], [' false']);
  assert.equal(body.split('return true;').length - 1, 1, 'true を返すのは 1 か所');
  assert.ok(body.indexOf('return true;') > body.indexOf('changed('), '記録したあとに返す');
});
