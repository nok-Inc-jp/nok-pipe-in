// 作業台のカード（D0109）：番号・種類・名前の 2 行と、注意の札（web・bash）だけ。人の確認は、出るケーブルの上に出す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEAR, askLines, blockCardHtml, nearBox, portNames, reviewMark } from './blockCard.ts';
import { layoutWires } from '../domain/pipeWires.ts';
import { byName, seven, stage } from '../test/downFixtures.ts';
import { BLOCK_KINDS } from '../domain/pipeModel.ts';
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

// ---- 寄ったとき（D0110） ----

test('D0110-AC-12: カードに、頼む文の先頭と成果物の名前が入っている。ふだんは隠し、寄ったときだけ出す', () => {
  const m = seven(), s = byName(m, 'judge');
  s.prompt = '\n  5 つの観点で採点し、\n合わない所を書き出してください。\n';
  const html = card(m, s);
  assert.match(html, /<span class="ask[^"]*">5 つの観点で採点し、 合わない所を書き出してください。<\/span>/, '改行は空白にして、続けて見せる');
  assert.match(html, /<span class="out" title="成果物：07\.md">07\.md<\/span>/);
});

test('D0110-AC-12: 頼む文が空なら「頼む文がまだありません」と出す。長い文は先頭だけを入れる', () => {
  const m = seven(), s = byName(m, 'judge');
  s.prompt = ' \n ';
  assert.match(card(m, s), /<span class="ask none">頼む文がまだありません<\/span>/);
  s.prompt = 'あ'.repeat(5000);
  assert.ok(/<span class="ask">([^<]*)</.exec(card(m, s))![1]!.length <= 200);
});

test('D0110-AC-12: どの種類のブロックでも、131〜200% で、頼む文が 1〜2 行入る', () => {
  for (const kind of BLOCK_KINDS) {
    const lines = [1.31, 1.5, 1.75, 2].map((z) => askLines(kind, z));
    for (const n of lines) assert.ok(n === 1 || n === 2, `${kind}：${lines}`);
    assert.equal(lines.at(-1), 2, `${kind} は 200% なら 2 行`);
  }
  assert.equal(NEAR.head + NEAR.name, 44, '番号と名前の行の高さは、ふだんと同じ');
});

test('D0110-AC-12（画面で見つけた不具合）：六角形と平行四辺形でも、右の端の字が斜めの辺にかからない', () => {
  // 斜めの辺は、六角形で 22・平行四辺形で 20（形の座標）だけ内側に入る。字の行は、上から 20〜80% の高さにある
  for (const [kind, w, slant] of [['verify', 260, 22], ['outside', 240, 20]] as const) for (const z of [1.31, 1.5, 2]) {
    const b = nearBox(kind, z);
    assert.ok(w * z - (b.x + b.w) >= slant * z * 0.8, `${kind} ${z}：${w * z - b.x - b.w}`);
    assert.ok(b.w > 150, '字を置く幅は残る');
  }
});

test('D0110-AC-14: 頼む文と成果物の名前にある記号は、そのままの字で出る', () => {
  const m = seven(), s = byName(m, 'judge'), bad = '<img src=x onerror="a()">&';
  s.prompt = bad;
  s.output = bad;
  const html = card(m, s);
  assert.doesNotMatch(html, /<img|onerror="/);
  assert.equal([...html.matchAll(/&lt;img src=x onerror=&quot;a\(\)&quot;&gt;&amp;/g)].length, 3, '頼む文・成果物の名前・重ねたときの字');
});

test('D0110-AC-13: 差し口のそばに名前が出る（上は「入」、下は「次へ」、差し戻しの出口は「戻す」）', () => {
  const m = seven(), wires = layoutWires(m), names = portNames(m, wires);
  const at = (id: string): string[] => names.filter((n) => n.id === id).map((n) => n.text).sort();
  assert.deepEqual(at(byName(m, 'judge').id), ['入', '戻す', '次へ'].sort());
  assert.deepEqual(at(byName(m, 'survey').id), ['入', '次へ'].sort(), '自分をやり直す判定には、差し戻しのケーブルが無い');
  assert.deepEqual(at(byName(m, 'triage').id), ['入'], '仕分けの出口には、行き先の名札がある');
  assert.deepEqual(at(m.frames[0]!.id), ['入', '次へ'].sort(), '並列の枠');
  assert.deepEqual(at(byName(m, 'flow').id), [], '枠の中の段には、差し口が無い');
  for (const n of names) {
    const ends = wires.flatMap((w) => [w.points[0]!, w.points.at(-1)!]);
    assert.ok(ends.some((p) => Math.hypot(p.x - n.x, p.y - n.y) < 40), `${n.text} は差し口のそば`);
  }
});

test('D0110-AC-13: まだ何も差さっていない入口にも「入」が出る', () => {
  const m = seven(), s = byName(m, 'spec');
  byName(m, 'triage').routes = byName(m, 'triage').routes.filter((r) => r.to !== s.id);
  assert.ok(portNames(m, layoutWires(m)).some((n) => n.id === s.id && n.text === '入'));
});
