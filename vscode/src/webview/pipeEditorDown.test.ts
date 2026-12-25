// 作業台の画面のつなぎ込み（D0109）：縦の向き・順番を決め直す所・開いたときの見せ方。
// パネルのスクリプトは DOM を要るので、ソースを文字で読んで確かめる。実際の見え方と手ざわりは、ブラウザで見る（AC-06・12・23）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { functionBody, withoutComments } from '../test/sourceText.ts';
import { renderPipeEditorHtml } from '../view/pipeEditorHtml.ts';

const CODE = withoutComments(readFileSync(new URL('./pipeEditor.ts', import.meta.url), 'utf8'));
const HTML = renderPipeEditorHtml({ nonce: 'n', scriptUri: 's.js', cspSource: 'c' });

test('D0109-AC-05: 開いたとき・並べ直したときは openView で見せ、「全体を見る」だけが全体を縮めて入れる', () => {
  assert.match(functionBody(CODE, 'show') ?? '', /openView\(/);
  assert.match(functionBody(CODE, 'fit') ?? '', /fitView\(/);
  assert.match(functionBody(CODE, 'arrange') ?? '', /show\(\)/);
  assert.match(CODE, /requestAnimationFrame\(show\)/, '読み込んだあと');
  assert.match(CODE, /ResizeObserver\(\(\) => \{ if \(st\.m && !st\.viewMoved\) show\(\); \}\)/);
});

test('D0109-AC-07: カードは blockCardHtml が作る（画面の中で札を足さない）', () => {
  assert.match(functionBody(CODE, 'stageHtml') ?? '', /blockCardHtml\(/);
  assert.doesNotMatch(CODE, /function chips\(/);
});

test('D0109-AC-12: 新しくつなぐ・差し直す・挟むは、domain の決まり（plugIn・replug・insertBetween）を通る', () => {
  assert.match(functionBody(CODE, 'link') ?? '', /plugIn\(/);
  assert.match(CODE, /replug\(m, wire, to\)/);
  assert.match(functionBody(CODE, 'dropInto') ?? '', /insertBetween\(/);
});

test('D0109-AC-12: 空きのコンセントは下向き（真上から差す）に描く', () => {
  assert.match(CODE, /socketSvg\(e\.x, e\.y, 90, false\)/);
});

test('D0109-AC-12: 動きを減らす設定では、押し込みの動きを出さない', () => {
  assert.match(HTML, /@media \(prefers-reduced-motion: reduce\) \{ \.plug-in\.snap \{ animation: none; \} \}/);
});

test('D0109-AC-18: 枠の中で左右を入れ替えたときと、枠に入った・出たときだけ、動かしたあとに順番を決め直す', () => {
  const body = functionBody(CODE, 'settleMoved') ?? '';
  assert.match(body, /settleOrder\(model\(\), \{ sortFrames: true \}\)/);
  assert.equal(CODE.split('settleMoved(').length - 1, 4, '決める関数と、動かす 3 通り（1 つ・まとめて・枠）');
});

test('D0109-AC-13: 案内の文は、左右でなく上下で書く', () => {
  const said = [...CODE.matchAll(/'([^'\n]*)'|`([^`]*)`/g)].map((x) => x[1] ?? x[2] ?? '').filter((t) => /プラグ|コンセント|つながり|並べ/.test(t));
  assert.ok(said.length >= 5);
  for (const t of said) assert.doesNotMatch(t, /右のプラグ|左のコンセント|いちばん左|右にある段|左から右/, t);
});

test('D0109-AC-23: 段の名前は 16px、種類は 14px、札は 12px 以上', () => {
  const size = (sel: string): number => Number(new RegExp(`${sel.replace(/[.]/g, '\\.')} \\{[^}]*font-size: ([\\d.]+)px`).exec(HTML)?.[1]);
  assert.equal(size('.node .lb'), 16);
  assert.equal(size('.node .kd'), 14);
  assert.ok(size('.node .chip') >= 12, `${size('.node .chip')}`);
  assert.ok(size('.node .no') >= 12);
  assert.ok(Number(/\.tag text \{[^}]*font-size: ([\d.]+)px/.exec(HTML)?.[1]) >= 12);
});

test('D0109-AC-01（画面で見つけた不具合）：「始まり」「終わり」の字の置き場所も、段と同じ所で決める（左上にずれない）', () => {
  assert.match(functionBody(CODE, 'place') ?? '', /INSET\[s \? blockShape\(s\.kind\) : 'terminal'\]/);
});

test('D0109-AC-12（画面で見つけた不具合）：手に持ったケーブルとプラグは、ブロックの上の層に描く（ブロックの裏に隠れない）', () => {
  assert.match(functionBody(CODE, 'renderWorld') ?? '', /<svg class="wires hand"[^>]*><g class="in-hand" id="in-hand"><\/g><\/svg>/);
  assert.doesNotMatch(functionBody(CODE, 'drawWires') ?? '', /id="in-hand"/);
  const z = (sel: string): number => Number(new RegExp(`${sel.replace(/[.]/g, '\\.')} \\{[^}]*z-index: (\\d+)`).exec(HTML)?.[1]);
  assert.ok(z('.wires.hand') > Math.max(z('.node > svg.shape'), z('.node .body'), z('.port')), `${z('.wires.hand')}`);
});

test('D0109-AC-23（画面で見つけた不具合）：注意の札と並列の枠の名前は、字と背景の比が 4.5 以上になる色の組にする', () => {
  const rule = (sel: string): string => new RegExp(`${sel.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(HTML)?.[1] ?? '';
  // 色はテーマで変わるので、字の色へ寄せる・背景の色で抜く、の形で確かめる（数は画面で測る）
  assert.match(rule('.node .chip.warn'), /color: color-mix\(in srgb, var\(--return\) \d+%, var\(--ink\)\)/);
  assert.match(HTML, /\.node\.sel \.kd, \.node\.sel \.chip\.warn \{ color: var\(--ink\); \}/, '選んだカードは背景の色が変わるので、字の色で書く');
  assert.match(rule('.frame .ftab'), /background: color-mix\(in srgb, var\(--par\) \d+%, var\(--ink\)\);[^}]*color: var\(--paper\)/);
});

test('D0109-AC-06（画面で見つけた不具合）：右下の「ひとこと」は、真ん中の列（「終わり」）にかからない幅で折り返す', () => {
  // 「終わり」は幅 120 で真ん中にある。右の余白 10 と合わせて、面の半分から 75 以上を引く
  const cut = Number(/\.toast \{[^}]*max-width: [^;]*calc\(50% - (\d+)px\)/.exec(HTML)?.[1]);
  assert.ok(cut >= 75, `${cut}`);
});
