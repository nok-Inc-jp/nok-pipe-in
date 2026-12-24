// 作業台のカード（D0109）：番号・種類・名前の 2 行と、注意の札（web・bash）だけ。人の確認は、出るケーブルの上に出す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockCardHtml, reviewMark } from './blockCard.ts';
import { layoutWires } from '../domain/pipeWires.ts';
import { byName, seven, stage } from '../test/downFixtures.ts';
import type { PipeModel, StageModel } from '../domain/pipeModel.ts';

const card = (m: PipeModel, s: StageModel, n = 3): string => blockCardHtml(m, s, n, '<svg></svg>');
const chips = (html: string): string[] => [...html.matchAll(/<span class="chip[^"]*"[^>]*>([^<]*)<\/span>/g)].map((x) => x[1]!);

test('D0109-AC-07: カードには番号・種類・名前が出る', () => {
  const m = seven(), html = card(m, byName(m, 'judge'), 7);
  assert.match(html, /<span class="no">7<\/span>/);
  assert.match(html, /<span class="kd">調べる[^<]*<\/span>/);
  assert.match(html, /<span class="lb" title="ルーブリックの審査">ルーブリックの審査<\/span>/, '長くて切れても、重ねると全部読める');
});

test('D0109-AC-07: Web を使う段と Bash を使う段には、注意の札が出る', () => {
  const m = seven(), s = byName(m, 'spec');
  assert.deepEqual(chips(card(m, s)), ['web']);
  s.bash = true;
  assert.deepEqual(chips(card(m, s)), ['web', 'bash']);
  s.web = 'off';
  assert.deepEqual(chips(card(m, s)), ['bash']);
});

test('D0109-AC-07: ほかの札（書ける範囲・分岐の数・SDK の設定・判定）は出さない', () => {
  const m = seven(), s = byName(m, 'triage');
  Object.assign(s, { access: 'code', permissionMode: 'plan', thinking: 4000, fallbackModel: 'x', systemAppend: 'x', addDirs: ['x'], mcp: ['mcp__a__b'], agents: [{ name: 'a', description: 'd', prompt: 'p', tools: [], model: '' }] });
  assert.deepEqual(chips(card(m, s)), []);
  assert.deepEqual(chips(card(m, byName(m, 'verify'))), []);
});

test('D0109-AC-07: 自分をやり直す判定はケーブルが無いので、種類のとなりに「やり直す」と書く（D0005 の札の代わり）', () => {
  const m = seven();
  assert.match(card(m, byName(m, 'survey')), /<span class="kd"[^>]*>確かめる・やり直す<\/span>/);
  assert.doesNotMatch(card(m, byName(m, 'verify')), /やり直す/, '前の段へ戻す判定は、赤いケーブルで分かる');
  assert.doesNotMatch(card(m, byName(m, 'spec')), /やり直す/);
});

test('D0109-AC-08: 「人の確認」は、出るケーブルが 1 本なら、そのケーブルの上。カードには出さない', () => {
  const m = seven(), s = byName(m, 'survey');
  assert.doesNotMatch(card(m, s), /人の確認/);
  const w = layoutWires(m).find((x) => x.kind === 'next' && x.from === s.id)!, at = reviewMark(m, w)!;
  assert.equal(at.x, w.points[0]!.x, 'ケーブルの線の上');
  assert.ok(at.y > w.points[0]!.y && at.y < w.points.at(-1)!.y, '段と、次のコンセントのあいだ');
});

test('D0109-AC-08: 出るケーブルが 1 本でない段では、カードの中に出す', () => {
  const m = seven(), t = byName(m, 'triage'), s = byName(m, 'survey');
  t.review = true;
  assert.match(card(m, t), /人の確認/, '分岐の段');
  for (const w of layoutWires(m).filter((x) => x.from === t.id)) assert.equal(reviewMark(m, w), null);
  s.next = null;
  assert.match(card(m, s), /人の確認/, 'まだつないでいない段');
});

test('D0109-AC-08: 人の確認が無い段・差し戻し・枠から出るケーブルには出さない', () => {
  const m = seven();
  const marked = layoutWires(m).filter((w) => reviewMark(m, w) !== null).map((w) => w.from);
  assert.deepEqual(marked, [byName(m, 'survey').id]);
});

test('D0109-AC-07: 外から来た文字は、そのまま HTML にしない', () => {
  const m = seven(), s = stage('x', 'code', 0, 0, { label: '<img src=x>"' });
  m.stages.push(s);
  const html = card(m, s);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x&gt;&quot;/);
});
