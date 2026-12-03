// 色だけに頼らない（D0102-AC-22）：失敗の跡・止めるボタン・塗りの各印に、色の名前（クラス）とは別に、文字か形がある。
// どの設定でも、動いている節に「動いている」の文字がある。CSS の点線・太さは panelHtmlMotion.test.ts が見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMBOS, bodyWith, devSnapshot, flowWith, label, nodeGroup, svgOfBody, tagsWithClass, textsWithClass, viewOfSnap } from '../test/displayFixtures.ts';
import { runningView } from '../test/liveFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';

const LIST = listView([row()]);

test('D0102-AC-22: どの設定の組み合わせでも、動いている節に「● 動いている」の文字と、経過の文字がある（今のまま通る。守る）', () => {
  for (const d of COMBOS) {
    const svg = svgOfBody(bodyWith(runningView(83), LIST, null, d));
    const group = nodeGroup(svg, 'design');
    assert.match(group, /● 動いている/, label(d));
    assert.match(group, /経過 <tspan class="elapsed"/, label(d));
  }
});

test('D0102-AC-22: 失敗の跡の外枠は、色のクラスのほかに文字（heal-word の「N回失敗 → やり直しで合格」）を伴い、戻る矢印の札は文字「やり直し N回」', () => {
  const view = viewOfSnap(devSnapshot({ fails: 1, final: 'PASSED' }));
  const svg = flowWith(view.nodes, new Set(), null, view.frames, { motion: 'none', retry: 'heal', healed: new Map([['verdict', 1]]) });
  assert.equal(tagsWithClass(svg, 'rect', 'heal-ring').length, 1, '外枠（まだ無い）');
  assert.equal(textsWithClass(svg, 'heal-word').length, 1, '文字が外枠に付く');
  assert.match(svg, /<text class="loop-label"[^>]*>やり直し 1回<\/text>/);
  assert.match(svg, /<g class="loop[^"]*\bis-heal\b[^"]*"[^>]*><title>[^<]*<\/title>/, 'タイトルも持つ（読み上げ）');
});

test('D0102-AC-22: 止めるボタンは文字（「動きを止める」「動きを戻す」）と aria-pressed を持つ。色だけの印ではない', () => {
  const body = bodyWith(runningView(83), LIST, null, { motion: 'train', retry: 'arrow' });
  assert.match(body, /<button[^>]* data-motion-stop[^>]* aria-pressed="false"[^>]*>動きを止める<\/button>/, '文字と aria-pressed（まだ無い）');
});

test('D0102-AC-22: 塗りの各印は、色のほかに形（太さ・破線の長さ stroke-dasharray）を持つ：is-full の線は全長、is-run の線は途中までの長さ', () => {
  const view = runningView(83);
  const svg = flowWith(view.nodes, new Set(), null, view.frames, { motion: 'fill', retry: 'arrow' });
  const fills = tagsWithClass(svg, 'line', 'fill');
  assert.ok(fills.length > 0, '塗りの線がある（まだ無い）');
  assert.ok(fills.every((t) => /stroke-dasharray="[\d.]+ 100"/.test(t) || /\bis-full\b/.test(t)), '全部の塗りの線が長さを持つか全部塗り');
  assert.ok(fills.some((t) => /\bis-run\b/.test(t) && /stroke-dasharray="(?!100 )[\d.]+ 100"/.test(t)), '途中までの線がある');
});
