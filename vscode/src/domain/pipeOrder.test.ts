// 段の順番（D0109）：位置ではなく、つなぎと今までの順番で決める。つなぐ向きは上下で決まる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { END, membersOf, orderStages, pipeFiles } from './pipeModel.ts';
import type { PipeModel } from './pipeModel.ts';
import { settleOrder } from './pipeOrder.ts';
import { insertBetween, plugIn, replug } from './pipeLinks.ts';
import { layoutWires } from './pipeWires.ts';
import { putInFrame } from './pipeEdit.ts';
import { byName, chain, names, seven, stage } from '../test/downFixtures.ts';

const order = (m: PipeModel): string[] => names(orderStages(m));
const st = (m: PipeModel, id: string) => m.stages.find((s) => s.id === id)!;

test('D0109-AC-16: ブロックを動かしただけでは、番号も pipe.toml も prompts/ の名前も変わらない', () => {
  const m = seven(), was = pipeFiles(m), ord = order(m);
  const s = byName(m, 'judge');
  for (const [x, y] of [[-900, -900], [3000, 0], [0, 5000]] as const) {
    Object.assign(s, { x, y });
    settleOrder(m);
    assert.deepEqual(order(m), ord);
    const now = pipeFiles(m);
    assert.equal(now['pipe.toml'], was['pipe.toml']);
    assert.deepEqual(Object.keys(now), Object.keys(was));
  }
});

test('D0109-AC-17: つなぎを変えたときは、つなぎが守れる順番のうち、今までの順番にいちばん近いものになる', () => {
  const m = chain();
  m.stages.push(stage('n', 'code', 500, 200), stage('o', 'code', 500, 900));
  assert.deepEqual(order(m), ['a', 'b', 'c', 'n', 'o'], '置いただけなら、うしろに足される');
  st(m, 'n').next = 'b';
  assert.equal(settleOrder(m), true);
  assert.deepEqual(order(m), ['a', 'n', 'b', 'c', 'o'], 'n は b の前へ。ほかの並びは変わらない');
  assert.equal(settleOrder(m), true);
  assert.deepEqual(order(m), ['a', 'n', 'b', 'c', 'o'], 'もう一度決め直しても同じ');
});

test('D0109-AC-17: 差し戻しの先は、戻す段より前に並ぶ', () => {
  const m = chain();
  m.stages.push(stage('n', 'code', 500, 200, { next: END }));
  Object.assign(st(m, 'b'), { onFail: 'n', check: { on: true, verdict: true, command: '', maxRetries: 2 } });
  settleOrder(m);
  assert.ok(order(m).indexOf('n') < order(m).indexOf('b'));
});

test('D0109-AC-17: 並列の枠の行き先は、枠のすぐ次になる。「終わり」へ行く枠は、いちばんうしろになる', () => {
  const m = seven();
  assert.deepEqual(order(m), ['triage', 'survey', 'flow', 'seq', 'verify', 'spec', 'judge']);
  const f = m.frames[0]!;
  m.stages.push(stage('n', 'code', 400, 900, { next: END }));
  f.next = 'n';
  st(m, 'n').next = byName(m, 'verify').id;
  settleOrder(m);
  assert.deepEqual(order(m), ['triage', 'survey', 'flow', 'seq', 'n', 'verify', 'spec', 'judge']);
  f.next = END;
  byName(m, 'verify').onFail = null;
  settleOrder(m);
  assert.deepEqual(order(m).slice(-2), ['flow', 'seq']);
});

test('D0109-AC-18: 並列の枠の中で左右を入れ替えたときだけは、位置で順番が替わる', () => {
  const m = seven(), a = byName(m, 'flow'), b = byName(m, 'seq');
  [a.x, b.x] = [b.x, a.x];
  settleOrder(m, { sortFrames: true });
  assert.deepEqual(names(membersOf(m, m.frames[0]!)), ['seq', 'flow']);
  assert.deepEqual(order(m), ['triage', 'survey', 'seq', 'flow', 'verify', 'spec', 'judge']);
});

test('D0109-AC-18: 枠に入れた段は、枠の中のいちばん右・いちばんうしろに並ぶ', () => {
  const m = seven();
  m.stages.push(stage('n', 'code', 2000, 100));
  assert.equal(putInFrame(m, ['n'], m.frames[0]!.id).changed, true);
  assert.deepEqual(names(membersOf(m, m.frames[0]!)), ['flow', 'seq', 'n']);
  assert.deepEqual(order(m), ['triage', 'survey', 'flow', 'seq', 'n', 'verify', 'spec', 'judge']);
  const f = m.frames[0]!, n = st(m, 'n');
  assert.ok(n.x > byName(m, 'seq').x && n.x < f.x + f.w && n.y === byName(m, 'seq').y);
});

test('D0109-AC-13: 下にある段へ差すと次の段（仕分けからは分岐）、上にある段へ差すと差し戻し、自分へ差すとやり直し', () => {
  const m = chain();
  st(m, 'a').next = null;
  assert.equal(plugIn(m, 'a', 'c').changed, true);
  assert.equal(st(m, 'a').next, 'c');
  const back = plugIn(m, 'c', 'a');
  assert.equal(back.changed, true);
  assert.deepEqual([st(m, 'c').onFail, st(m, 'c').check.on], ['a', true]);
  const self = plugIn(m, 'b', 'b');
  assert.equal(self.changed, true);
  assert.deepEqual([st(m, 'b').onFail, st(m, 'b').check.on], [null, true]);
  m.stages.push(stage('t', 'branch', 500, 100));
  assert.equal(plugIn(m, 't', 'a').changed, true);
  assert.equal(plugIn(m, 't', END).changed, true);
  assert.deepEqual(st(m, 't').routes.map((r) => r.to), ['a', END]);
});

test('D0109-AC-13: 向きを決めるのは番号でなく上下（番号が前でも、下にあれば次の段）', () => {
  const m = chain();
  m.stages = [m.stages[1]!, m.stages[0]!, m.stages[2]!]; // b, a, c の順（b は a より下にある）
  Object.assign(st(m, 'a'), { next: null });
  Object.assign(st(m, 'b'), { next: 'c' });
  const r = plugIn(m, 'a', 'b');
  assert.equal(r.changed, true);
  assert.equal(st(m, 'a').next, 'b');
  assert.deepEqual(order(m), ['a', 'b', 'c'], '順番も、つなぎに合わせて決め直す');
});

test('D0109-AC-14: つなぐと輪になるときは、つながずに理由を返す', () => {
  const m = chain();
  st(m, 'c').y = 0; // c を a より上へ動かす（a → b → c のつなぎは、そのまま）
  st(m, 'c').next = null;
  const was = JSON.stringify(m);
  const r = plugIn(m, 'c', 'a');
  assert.equal(r.changed, false);
  assert.match(r.message, /輪/);
  assert.equal(JSON.stringify(m), was, '何も変えない');
  const back = plugIn(m, 'a', 'c'); // 上にある c へ戻すと、c が a より前でなければならない
  assert.equal(back.changed, false);
  assert.match(back.message, /輪/);
  assert.equal(JSON.stringify(m), was);
});

test('D0109-AC-14: 差し直しでも、輪になるときは元のまま', () => {
  const m = chain();
  st(m, 'a').y = 700; // a を c より下へ
  const w = layoutWires(m).find((x) => x.from === 'c' && x.kind === 'next')!, was = JSON.stringify(m);
  const r = replug(m, w, 'a');
  assert.equal(r.changed, false);
  assert.match(r.message, /輪/);
  assert.equal(JSON.stringify(m), was);
});

test('D0109-AC-15: つながっていないブロックを次の段のケーブルに落とすと間に挟まり、場所が足りなければ、下にある物を下へずらす', () => {
  const m = chain();
  m.stages.push(stage('n', 'code', 600, 100), stage('side', 'research', 900, 380));
  const was = Object.fromEntries(m.stages.map((s) => [s.id, { x: s.x, y: s.y }])), endY = m.end.y;
  const w = layoutWires(m).find((x) => x.from === 'a' && x.to === 'b')!;
  const r = insertBetween(m, w, 'n');
  assert.equal(r.changed, true);
  assert.deepEqual([st(m, 'a').next, st(m, 'n').next], ['n', 'b']);
  assert.deepEqual(order(m).slice(0, 3), ['a', 'n', 'b']);
  assert.ok(st(m, 'n').y > st(m, 'a').y && st(m, 'n').y < st(m, 'b').y);
  const shift = st(m, 'b').y - was.b!.y;
  assert.ok(shift > 0);
  assert.deepEqual([st(m, 'c').y - was.c!.y, m.end.y - endY], [shift, shift], '下にある物は、同じだけ下へ');
  assert.deepEqual([st(m, 'a').y, st(m, 'side').y], [was.a!.y, was.side!.y], 'b より上にある物は動かない');
  for (const s of m.stages) if (s.id !== 'n') assert.equal(s.x, was[s.id]!.x, '横には動かない');
});
