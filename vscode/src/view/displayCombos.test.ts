// 6 つの組み合わせ（train・fill・none × arrow・heal。D0102-AC-24）：どれでも、今ある操作の印が変わらない。
// 差し戻しの節の data-reasons・並列の枠の段の data-logpick・止まっているかもの段の data-quiet・拡大縮小のボタン・確認待ちの返事のボタンは、
// 設定に関わらず同じ（動きと跡の足し分は、図の中の玉・塗り・外枠などだけ）。表示の設定は、描く前に domain の値として決まって渡る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reasonNodeIds } from '../domain/pipelineView.ts';
import type { PipelineView } from '../domain/pipelineView.ts';
import { runEntry } from '../test/checkFixtures.ts';
import { COMBOS, bodyWith, label, svgOfBody } from '../test/displayFixtures.ts';
import { groupView } from '../test/groupFixtures.ts';
import { viewAt, waitingView } from '../test/liveFixtures.ts';
import { showcaseView } from '../test/reasonFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';
import { STALE_AFTER_SEC, staleSnapshot } from '../test/staleFixtures.ts';

const LIST = listView([row({ key: 'here|', state: 'running' })]);
const attrValues = (markup: string, name: string): string[] => [...markup.matchAll(new RegExp(`\\sdata-${name}="([^"]*)"`, 'g'))].map((m) => m[1]!);
const tagsWith = (markup: string, name: string): string[] => [...markup.matchAll(new RegExp(`<[a-z]+\\b[^>]*\\sdata-${name}\\b[^>]*>`, 'g'))].map((m) => m[0]);

const VIEWS: [string, PipelineView, number | null][] = [
  ['差し戻しの理由を持つ見本', showcaseView(), null],
  ['並列の枠で段が動いている', groupView([runEntry('survey', 1)]), null],
  ['止まっているかもの段', viewAt(staleSnapshot(), 0), STALE_AFTER_SEC],
  ['確認待ち', waitingView(40), null],
];

for (const [name, view, stale] of VIEWS) {
  const base = bodyWith(view, LIST, stale, { motion: 'train', retry: 'arrow' });
  for (const d of COMBOS) {
    test(`D0102-AC-24: ${label(d)}・${name}：図に data-motion が付き、押せる節・ログを選ぶ節・止まっているかもの印・拡大縮小のボタン・返事のボタンの HTML は、設定に関わらず同じ`, () => {
      const body = bodyWith(view, LIST, stale, d);
      assert.match(svgOfBody(body), new RegExp(`^<svg class="flow"[^>]* data-motion="${d.motion}"`), 'data-motion（まだ無い）');
      assert.deepEqual(attrValues(svgOfBody(body), 'reasons'), attrValues(svgOfBody(base), 'reasons'), 'data-reasons');
      assert.deepEqual(attrValues(svgOfBody(body), 'logpick'), attrValues(svgOfBody(base), 'logpick'), 'data-logpick');
      const nodeQuiet = (markup: string): string[] => tagsWith(markup, 'quiet').filter((t) => t.startsWith('<g '));
      assert.deepEqual(nodeQuiet(svgOfBody(body)), nodeQuiet(svgOfBody(base)), '節の data-quiet（玉の印は動きの足し分）');
      assert.deepEqual(tagsWith(body, 'zoom'), tagsWith(base, 'zoom'), '拡大・縮小のボタン');
      assert.deepEqual(tagsWith(body, 'reply'), tagsWith(base, 'reply'), '返事のボタン');
      assert.deepEqual(tagsWith(body, 'reply-id'), tagsWith(base, 'reply-id'), '返事の識別子');
    });
  }
}

test('D0102-AC-24: 見本の記録には、比べる印が本当にある（理由を持つ節・枠のログを選ぶ節・止まっているかもの印・拡大縮小のボタン）。空の比べにしない', () => {
  const [, show] = VIEWS[0]!;
  assert.ok(reasonNodeIds(show).length > 0 || attrValues(svgOfBody(bodyWith(show, LIST, null)), 'reasons').length > 0, 'data-reasons がある');
  const group = svgOfBody(bodyWith(VIEWS[1]![1], LIST, null));
  assert.ok(attrValues(group, 'logpick').length >= 1, 'data-logpick がある');
  const stale = svgOfBody(bodyWith(VIEWS[2]![1], LIST, STALE_AFTER_SEC));
  assert.ok(attrValues(stale, 'quiet').length >= 1, 'data-quiet がある');
  assert.equal(tagsWith(bodyWith(show, LIST, null), 'zoom').length, 3, '拡大・縮小のボタン 3 つ');
});
