// 倍率で変わる見せ方の、画面のつなぎ込み（D0110）。パネルのスクリプトは DOM を要るので、ソースを文字で読んで確かめる。
// 実際の見え方・指の下に残ること・速さ・明るさの比は、ブラウザで見る（AC-04・15・16）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { functionBody, withoutComments } from '../test/sourceText.ts';
import { renderPipeEditorHtml } from '../view/pipeEditorHtml.ts';

const CODE = withoutComments(readFileSync(new URL('./pipeEditor.ts', import.meta.url), 'utf8'));
const HTML = renderPipeEditorHtml({ nonce: 'n', scriptUri: 's.js', cspSource: 'c' });
const body = (name: string): string => { const b = functionBody(CODE, name); assert.ok(b, `${name} がある`); return b; };
/** area に付けた受け口の中身 */
const handler = (event: string): string => { const at = CODE.indexOf(`area.addEventListener('${event}'`); assert.ok(at >= 0); return CODE.slice(at, CODE.indexOf('\narea.addEventListener', at + 10)); };

test('D0110-AC-02: 倍率の表示は zoomText が決め、面に見せ方の印を付ける', () => {
  assert.match(body('applyView'), /zoomText\(/);
  assert.match(body('applyView'), /dataset\.zoom = /);
});

test('D0110-AC-03: 倍率を変える所では、パイプの形も「保存していない変更」も触らない', () => {
  for (const name of ['applyView', 'drawFar', 'goTo', 'zoomBy', 'tapFar']) assert.doesNotMatch(body(name), /changed\(|syncDirty\(|settleOrder\(|autoLayout\(|st\.m = /, name);
});

test('D0110-AC-09・D0110-AC-10: 帯の名前を押すと bandView、駅を続けて 2 回押すと centerView。1 回なら、その段を選ぶ', () => {
  const b = body('tapFar');
  assert.match(b, /goTo\(bandView\(/);
  assert.match(b, /goTo\(centerView\(/);
  assert.match(b, /selectOne\(\{ type: 'stage', id \}\)/);
  assert.match(handler('keydown'), /tapFar\(/, 'キーボードでも同じ');
});

test('D0110-AC-11: 俯瞰で面を押したら、ブロック・プラグ・ケーブルを調べる前に、図を動かす操作にする', () => {
  const down = handler('pointerdown'), look = down.indexOf("type: 'look'");
  assert.ok(look > 0);
  for (const later of ['[data-port]', "type: 'replug'", "type: 'move'", "type: 'box'"]) assert.ok(down.indexOf(later) > look, later);
  assert.match(down.slice(0, look), /isFar\(\)/);
  assert.match(HTML, /\.stage-area\[data-zoom="far"\] > \.world[^{]*\{[^}]*visibility: hidden;[^}]*pointer-events: none/, '隠れたブロックは押せず、Tab でも届かない');
});

test('D0110-AC-11: 俯瞰では、削除・貼り付け・複製・右クリックのメニューも働かない', () => {
  assert.match(handler('contextmenu'), /isFar\(\)/);
  assert.match(body('openMenuFromKeyboard'), /isFar\(\)/);
  const keys = CODE.slice(CODE.indexOf('const typingIn'));
  const guard = keys.indexOf('isFar()');
  assert.ok(guard > 0);
  for (const act of ['paste();', 'duplicate(picks())', 'deleteSelection();']) assert.ok(keys.indexOf(act) > guard, act);
  assert.ok(keys.indexOf('restore(undo(hist))') < guard && keys.indexOf('save(); return;') < guard, '元に戻す・保存は、俯瞰でもできる');
});

test('D0110-AC-11: 棚から置いたら 100% に寄って見せる。俯瞰のままケーブルに挟むことはしない', () => {
  assert.match(body('addBlock'), /isFar\(\)[^;]*centerView\(/);
  assert.match(CODE, /hoverDrop\(!isFar\(\) && inArea\(/);
});

test('D0110-AC-12: 寄ったときは nearBox の四角に字を置き、拡大を打ち消す', () => {
  assert.match(body('place'), /nearBox\(/);
  assert.match(body('place'), /askLines\(/);
  assert.match(HTML, /\[data-zoom="near"\] \.node:not\(\.term\) \.body \{ transform: scale\(calc\(1 \/ var\(--z, 1\)\)\)/);
  assert.match(HTML, /\.node \.ask, \.node \.out \{ display: none; \}/, 'ふだんは出さない');
});

test('D0110-AC-13: 差し口の名前は portNames が決め、寄ったときだけ出す', () => {
  assert.match(body('drawWires'), /portNames\(/);
  assert.match(HTML, /\.pname \{ display: none;/);
});

test('D0110-AC-15: 図は倍率か形が変わったときだけ描き直す。重ね替えは 0.2 秒以内で、動きを減らす設定では出さない', () => {
  assert.match(body('drawFar'), /if \(farZ === st\.view\.z\) return;/);
  assert.match(body('renderWorld'), /farZ = 0;/);
  assert.match(HTML, /\.world, \.far \{ transition: opacity \.18s, visibility \.18s; \}/);
  assert.match(HTML, /@media \(prefers-reduced-motion: reduce\) \{\s*\.world, \.far \{ transition: none; \}/);
});
