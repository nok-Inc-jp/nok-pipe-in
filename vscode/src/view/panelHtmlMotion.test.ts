// パネルの CSS と HTML の足し分（D0102）：動きの規則（AC-09・AC-13・AC-25）、見えない欄 2 つと表示のバー（AC-10・AC-12・AC-19・AC-20・AC-22）。
// CSS は test/cssBlocks.ts で波括弧を読む（`infinite` の数・keyframes の名前・no-preference の中か）。まだ作っていないものは、探して無いことで落ちる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractCss, keyframesInNoPreference, motionOutsideNoPreference, parseCss } from '../test/cssBlocks.ts';
import type { CssRule } from '../test/cssBlocks.ts';
import { COMBOS, bodyWith, label, panelWith } from '../test/displayFixtures.ts';
import { runningView } from '../test/liveFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';

const NONCE = 'TESTNONCE';
const NO_PREF = /prefers-reduced-motion\s*:\s*no-preference/;
const view = runningView(83);
const html = panelWith(view, NONCE, listView([row({ key: 'here|', state: 'waiting', waitingSec: 40 })]), null, { motion: 'train', retry: 'arrow' });
const css = extractCss(html);
const rules = parseCss(css);
const has = (r: CssRule, re: RegExp): boolean => re.test(r.selector);

// AC-27（画面で見つけた重なり）：失敗の跡の文字は、下へ伸びる線の上でも読める
test('D0102-AC-27: .heal-word は背景の色の縁取り（paint-order: stroke と stroke: var(--vscode-editor-background)）を持ち、線が文字の後ろを通っても読める', () => {
  const word = rules.find((r) => has(r, /\.heal-word/) && !r.keyframes);
  assert.ok(word !== undefined, '.heal-word の規則がある');
  assert.match(word.body, /paint-order\s*:\s*stroke/);
  assert.match(word.body, /stroke\s*:\s*var\(--vscode-editor-background/);
});

test('D0102-AC-09: keyframes は flash と train の 2 つだけ（pulse・attention・run-attention・flow は無い）で、どちらも no-preference の中', () => {
  const names = rules.filter((r) => r.keyframes).map((r) => r.selector.replace('@keyframes', '').trim());
  assert.deepEqual([...names].sort(), ['flash', 'train']);
  assert.deepEqual([...keyframesInNoPreference(css)].sort(), ['flash', 'train']);
});

test('D0102-AC-09: 動き（animation・keyframes）は no-preference の中だけにある', () => {
  assert.deepEqual(motionOutsideNoPreference(css), []);
});

test('D0102-AC-09: infinite を持つ規則は玉の規則（.flow .train）ただ 1 つで、no-preference の中にある', () => {
  const infinite = rules.filter((r) => !r.keyframes && /\binfinite\b/.test(r.body));
  assert.equal(infinite.length, 1, infinite.map((r) => r.selector).join(' / '));
  assert.match(infinite[0]!.selector, /\.flow\s+\.train\b/);
  assert.match(infinite[0]!.media ?? '', NO_PREF);
});

test('D0102-AC-09: 一覧の確認待ちの行は止まった黄の枠で、animation を持たず、動かない box-shadow を持つ', () => {
  assert.doesNotMatch(css, /run-attention/);
  const waiting = rules.filter((r) => has(r, /\.run-row\.is-waiting\s*$/));
  assert.ok(waiting.length > 0, '.run-row.is-waiting の規則がある');
  assert.ok(waiting.every((r) => !/animation/.test(r.body)), '確認待ちの行に animation が無い');
  assert.ok(waiting.some((r) => /box-shadow\s*:/.test(r.body)), '動かない box-shadow がある');
});

test('D0102-AC-13: 光の面は外の CSS では display: none で、no-preference の中の .flow:not(.is-still) .glow だけが見せる', () => {
  const glow = rules.filter((r) => has(r, /\.glow\b/) && !r.keyframes);
  assert.ok(glow.length > 0, '.glow の規則がある（まだ無い）');
  assert.ok(glow.some((r) => r.media === null && /display\s*:\s*none/.test(r.body) && !has(r, /is-stale|is-still/)), '外では隠す');
  const shown = glow.filter((r) => has(r, /\.flow:not\(\.is-still\)\s+\.glow\b/));
  assert.equal(shown.length, 1, '見せる規則は 1 つ');
  assert.match(shown[0]!.media ?? '', NO_PREF);
  assert.doesNotMatch(shown[0]!.body, /display\s*:\s*none/);
});

test('D0102-AC-13: 玉の規則（.flow .train の animation）は no-preference の中だけにある', () => {
  const train = rules.filter((r) => has(r, /\.train\b/) && !r.keyframes && /animation/.test(r.body));
  assert.ok(train.length > 0, '玉の animation の規則がある（まだ無い）');
  assert.ok(train.every((r) => NO_PREF.test(r.media ?? '')), train.map((r) => `${r.media ?? '外'} ${r.selector}`).join(' / '));
});

test('D0102-AC-10: 止めた印（.flow.is-still）は、玉と光の面を隠し、塗りのなめらかな変化（transition）を外す', () => {
  const still = rules.filter((r) => has(r, /\.flow\.is-still\b/));
  assert.ok(still.length > 0, '.flow.is-still の規則がある（まだ無い）');
  assert.ok(still.some((r) => has(r, /\.train\b/) && /display\s*:\s*none/.test(r.body)), '玉を隠す');
  assert.ok(still.some((r) => has(r, /\.fill\b/) && /transition\s*:\s*none/.test(r.body)), '塗りの transition を外す');
});

test('D0102-AC-25: 止まっているかもの規則が勝つ：.train.is-stale と .node.is-stale .glow は display: none', () => {
  const stale = rules.filter((r) => has(r, /\.train\.is-stale\b|\.node\.is-stale\s+\.glow\b/));
  assert.ok(stale.some((r) => has(r, /\.train\.is-stale\b/) && /display\s*:\s*none/.test(r.body)), '玉を隠す');
  assert.ok(stale.some((r) => has(r, /\.node\.is-stale\s+\.glow\b/) && /display\s*:\s*none/.test(r.body)), '光の面を隠す');
});

test('D0102-AC-22: 塗りは太さ 3 の線で、なめらかな変化（transition）は no-preference の中だけ。失敗の跡は点線（stroke-dasharray）', () => {
  const fill = rules.filter((r) => has(r, /\.flow\s+\.fill\b/) && !r.keyframes);
  assert.ok(fill.some((r) => /stroke-width\s*:\s*3\b/.test(r.body)), '太さ 3');
  assert.ok(fill.filter((r) => /transition/.test(r.body)).every((r) => NO_PREF.test(r.media ?? '')), 'transition は no-preference の中');
  assert.ok(rules.some((r) => has(r, /\.heal-ring\b/) && /stroke-dasharray/.test(r.body)), '外枠は点線');
  assert.ok(rules.some((r) => has(r, /\.loop\.is-heal\b/) && /stroke-dasharray/.test(r.body)), 'やり直しの矢印は破線');
});

// ---- 見えない欄と表示のバー ----

test('D0102-AC-19: 本体の外（.root の外）に role="alert" の欄が 1 つあり、中身は空で、見た目では隠す（sr-only）', () => {
  const m = /<div class="sr-only" role="alert" data-live="alert"><\/div>/.exec(html);
  assert.ok(m !== null, 'alert の欄がある（まだ無い）');
  assert.equal(html.split('data-live="alert"').length - 1, 1);
  const body = html.slice(html.indexOf('<body>'));
  const rootStart = body.indexOf('<div class="root">');
  const live = body.indexOf('data-live="alert"');
  const script = body.indexOf('<script');
  assert.ok(live > rootStart && live < script, 'alert の欄は <body> の中、スクリプトの前にある');
  assert.ok(!bodyWith(view, null, null, { motion: 'train', retry: 'arrow' }).includes('data-live='), '描き直しの本体には入らない');
});

test('D0102-AC-20: 本体の外に role="log" aria-live="polite" の欄が 1 つあり、中身は空', () => {
  assert.match(html, /<div class="sr-only" role="log" aria-live="polite" data-live="log"><\/div>/);
  assert.equal(html.split('data-live="log"').length - 1, 1);
});

test('D0102-AC-19: 見えない欄は描き直しの本体（renderViewBody）には入らない（入れ替わらない所に置く）', () => {
  const body = bodyWith(view, listView([row()]), null, { motion: 'train', retry: 'arrow' });
  assert.doesNotMatch(body, /data-live=/);
  assert.doesNotMatch(body, /role="alert"|role="log"/);
});

test('D0102-AC-10: train・fill の図に「動きを止める」のボタン（aria-pressed="false"・data-motion-stop）がある。none には無い', () => {
  for (const motion of ['train', 'fill'] as const) {
    const body = bodyWith(view, listView([row()]), null, { motion, retry: 'arrow' });
    assert.match(body, /<button type="button" data-motion-stop data-keep="motion-stop" aria-pressed="false">動きを止める<\/button>/, motion);
  }
  assert.doesNotMatch(bodyWith(view, listView([row()]), null, { motion: 'none', retry: 'arrow' }), /data-motion-stop/);
});

test('D0102-AC-12: 表示のバーは role="group" で、「表示の設定」のボタンはどの設定でも出る（none でも）', () => {
  for (const d of COMBOS) {
    const body = bodyWith(view, listView([row()]), null, d);
    assert.match(body, /<div class="display-bar" role="group" aria-label="図の表示">/, label(d));
    assert.match(body, /<button type="button" data-display-settings data-keep="display-settings">表示の設定<\/button>/, label(d));
  }
});
