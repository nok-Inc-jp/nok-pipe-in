// 俯瞰の図の SVG（D0110）：駅・名前・帯・札の出し方と、外から来た文字の扱い。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farMap } from '../domain/pipeFar.ts';
import { layoutWires } from '../domain/pipeWires.ts';
import type { PipeModel } from '../domain/pipeModel.ts';
import { farSvg } from './farSvg.ts';
import { renderPipeEditorHtml } from './pipeEditorHtml.ts';
import { byName, seven } from '../test/downFixtures.ts';

const draw = (m: PipeModel, z = 0.6, picked: string[] = []): string => farSvg(farMap(m, layoutWires(m), z), picked);
const CSS = renderPipeEditorHtml({ nonce: 'n', scriptUri: 's.js', cspSource: 'c' });
/** 画面に出る字（属性は除く） */
const words = (html: string): string[] => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]!);

test('D0110-AC-05: 駅は段ごとに 1 つ。番号・種類の字・注意の札は出さず、名前と「確認」「同時に」だけを出す', () => {
  const m = seven();
  byName(m, 'spec').bash = true;
  const html = draw(m), w = words(html);
  assert.equal([...html.matchAll(/data-far="/g)].length, m.stages.length);
  assert.equal(w.filter((t) => t === '確認').length, 1);
  assert.equal(w.filter((t) => t === '同時に').length, 1);
  for (const t of w) assert.doesNotMatch(t, /^(\d+|web|bash|調べる|文書と図|確かめる|外を見る|仕分け|人の確認)$/);
  for (const s of m.stages) assert.match(html, new RegExp(`data-far="${s.id}"[^>]*aria-label="${s.label}（`), '読み上げには、名前と種類が出る');
});

test('D0110-AC-06: 名前は 15px、帯の名前は 20px で、倍率によらない（図そのものは拡大・縮小しない）', () => {
  assert.match(CSS, /\.far \.nm \{[^}]*font-size: 15px/);
  assert.match(CSS, /\.far \.band-name \{[^}]*font-size: 20px/);
  for (const z of [0.4, 0.6]) assert.doesNotMatch(draw(seven(), z).replace(/<g class="tk[\s\S]*?<\/g>/g, ''), /<text[^>]*(font-size|scale)/);
});

test('D0110-AC-07: 帯の名前は押せる（ボタンとして読み上げ、Tab で届く）。帯の無い行き先は、ケーブルの上の名札にする', () => {
  const html = draw(seven());
  assert.deepEqual([...html.matchAll(/<g class="band-tag" data-band="(\d)" role="button" tabindex="0" aria-label="([^"]*)"/g)].map((x) => x[2]).sort(), ['仕様へ寄る', '図へ寄る'].sort());
  assert.ok(words(html).includes('どちらでもない'));
});

test('D0110-AC-10: 選んでいる段の駅に印が付く', () => {
  const m = seven(), id = byName(m, 'judge').id;
  assert.match(draw(m, 0.6, [id]), new RegExp(`class="far-st sel" data-far="${id}"`));
  assert.doesNotMatch(draw(m), /far-st sel/);
});

test('D0110-AC-14: 名前・行き先の名前にある記号は、そのままの字で出る', () => {
  const m = seven(), bad = '<img src=x onerror="a()">&';
  byName(m, 'survey').label = bad;
  byName(m, 'triage').routes[0]!.key = bad;
  byName(m, 'triage').routes[2]!.key = bad;
  for (const z of [0.4, 0.6]) {
    const html = draw(m, z);
    assert.doesNotMatch(html, /<img|onerror="/);
    assert.match(html, /&lt;/);
  }
});

test('D0110-AC-03: 図の HTML に style 属性を書かない（パネルの CSP で捨てられる）', () => {
  assert.doesNotMatch(draw(seven()), / style=/);
});

test('D0110-AC-07（画面で見つけた不具合）：同じ種類のケーブルが寄り添っても、間に縁の線が残らない（縁を先に、線をあとに描く）', () => {
  const html = draw(seven());
  for (const kind of ['next', 'route']) {
    const outs = [...html.matchAll(new RegExp(`class="cable-out ${kind}"`, 'g'))].map((x) => x.index), lines = [...html.matchAll(new RegExp(`class="wire ${kind}"`, 'g'))].map((x) => x.index);
    assert.ok(outs.length > 1 && outs.length === lines.length, kind);
    assert.ok(Math.max(...outs) < Math.min(...lines), kind);
  }
});

test('D0110-AC-12（画面で見つけた不具合）：ひし形でも、頼む文は名前の下の行に出る（短い文が名前の横に回り込まない）', () => {
  assert.match(CSS, /\.node\.diamond \.ask \{[^}]*flex: 0 0 100%/);
});
