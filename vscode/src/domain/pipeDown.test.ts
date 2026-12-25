// 縦の流れの作業台（D0109）：上から下への並べ方・ケーブルの入り方・読める大きさ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TERMINAL_SIZE, blockSize, frameOf, membersOf, newPipe, orderStages, pipeFromFiles } from './pipeModel.ts';
import type { PipeModel, Rect } from './pipeModel.ts';
import { blockRect, curvePoints, layoutWires } from './pipeWires.ts';
import type { Wire } from './pipeWires.ts';
import { dropTarget } from './pipeDrop.ts';
import { EXAMPLE_DATA } from './exampleData.ts';
import { exampleModel } from './pipeExamples.ts';
import { boundsOf, openView } from './pipeView.ts';
import { byName, centerX, chain, overlaps, passes, rectOf, seven, stage, termRect } from '../test/downFixtures.ts';

/** 段を n 個、一直線につないだ pipe.toml */
const lineToml = (n: number): string => ['[pipe]', 'kind = "linear"', 'label = "x"',
  ...Array.from({ length: n }, (_, i) => `[[stages]]\nname = "s${i + 1}"\noutput = "${i + 1}.md"\nprompt = "x"`)].join('\n');
const load = (toml: string): PipeModel => pipeFromFiles('p', toml, {}, null);
const SAMPLES: [string, () => PipeModel][] = [...EXAMPLE_DATA.map((e): [string, () => PipeModel] => [e.name, () => exampleModel(e, e.name)]), ['seven', seven], ['line12', () => load(lineToml(12))]];
const tip = (w: Wire) => w.points.at(-1)!;
const before = (w: Wire) => w.points.at(-2)!;

test('D0109-AC-01: 一本道のパイプは、段の中心が同じ縦の線にそろい、上から順番どおりに、重ならずに並ぶ', () => {
  const m = load(lineToml(6)), rs = [termRect(m.start), ...orderStages(m).map(rectOf), termRect(m.end)];
  for (const r of rs) assert.equal(centerX(r), centerX(rs[0]!));
  for (let i = 1; i < rs.length; i++) assert.ok(rs[i]!.y >= rs[i - 1]!.y + rs[i - 1]!.h + 40, `${i} 番目は、前の下に、プラグの入る間をあけて並ぶ`);
});

test('D0109-AC-02: 分岐の 1 本目の行き先は真下の列、2 本目からは右の列。「終わり」はいちばん下', () => {
  const m = seven(), t = rectOf(byName(m, 'triage')), one = rectOf(byName(m, 'survey')), two = rectOf(byName(m, 'spec'));
  assert.equal(centerX(one), centerX(t));
  assert.ok(one.y > t.y + t.h);
  assert.ok(two.x > t.x + t.w - 40 && centerX(two) > centerX(t) + 200, '2 本目は右の列');
  assert.ok(two.y > t.y + t.h, '2 本目も、仕分けより下');
  assert.equal(centerX(rectOf(byName(m, 'judge'))), centerX(two), '続きの段は、同じ列');
  for (const r of [...m.stages.map(rectOf), ...m.frames]) assert.ok(m.end.y >= r.y + r.h + 40, '終わりがいちばん下');
});

test('D0109-AC-02: 分岐が 3 本とも段へ行くなら、右へ 1 列ずつ増える', () => {
  const m = load(`[pipe]\nkind = "linear"\nlabel = "x"\n[[stages]]\nname = "t"\noutput = "0.md"\nprompt = "x"\n[stages.routes]\na = "s1"\nb = "s2"\nc = "s3"\n`
    + [1, 2, 3].map((i) => `[[stages]]\nname = "s${i}"\noutput = "${i}.md"\nnext = "end"\nprompt = "x"\n`).join(''));
  const xs = ['s1', 's2', 's3'].map((n) => centerX(rectOf(byName(m, n))));
  assert.equal(xs[0], centerX(rectOf(byName(m, 't'))));
  assert.ok(xs[1]! > xs[0]! && xs[2]! > xs[1]!);
});

test('D0109-AC-03: 並列の枠の中の段は、横 1 列に、順番どおり左から並び、枠は段の数だけ横に広がる', () => {
  const toml = (n: number): string => `[pipe]\nkind = "linear"\nlabel = "x"\n` + Array.from({ length: n }, (_, i) =>
    `[[stages]]\nname = "g${i + 1}"\noutput = "${i + 1}.md"\ngroup = "g"\nprompt = "x"\n`).join('');
  const widths = [2, 3, 4].map((n) => {
    const m = load(toml(n)), f = m.frames[0]!, ms = membersOf(m, f).map(rectOf);
    assert.deepEqual(membersOf(m, f).map((s) => s.name), Array.from({ length: n }, (_, i) => `g${i + 1}`));
    for (const r of ms) {
      assert.equal(r.y, ms[0]!.y);
      assert.ok(r.x > f.x && r.y > f.y && r.x + r.w < f.x + f.w && r.y + r.h < f.y + f.h, '段がまるごと枠の中');
    }
    for (let i = 1; i < ms.length; i++) assert.ok(ms[i]!.x >= ms[i - 1]!.x + ms[i - 1]!.w + 10);
    assert.equal(centerX(f), centerX(termRect(m.start)), '枠の中心も、同じ縦の線');
    return f.w;
  });
  assert.ok(widths[1]! > widths[0]! && widths[2]! > widths[1]!);
});

for (const [name, make] of SAMPLES) {
  test(`D0109-AC-04: 見本「${name}」は、ブロックと枠が重ならず、ケーブルがつなぐ相手のほかのブロックを横切らない`, () => {
    const m = make();
    const outer: [string, Rect][] = [...m.stages.filter((s) => !frameOf(m, s)).map((s): [string, Rect] => [s.id, rectOf(s)]), ...m.frames.map((f): [string, Rect] => [f.id, f]), ['start', termRect(m.start)], ['end', termRect(m.end)]];
    outer.forEach(([a, ra], i) => outer.slice(i + 1).forEach(([b, rb]) => assert.equal(overlaps(ra, rb), false, `${a} と ${b} が重なる`)));
    for (const w of layoutWires(m)) {
      const mine = new Set([w.from, w.to, m.stages.filter((s) => s.id === w.to || s.id === w.from).map((s) => frameOf(m, s)?.id)].flat());
      for (const [id, r] of outer) if (!mine.has(id)) assert.equal(passes(curvePoints(w.points), r), false, `${w.kind}:${w.from}→${w.to} が ${id} を通る`);
    }
  });
}

test('D0109-AC-04: 見本のケーブルどうしは、同じ所に重ならない（同じ向きの区間は 8px 以上離れる）', () => {
  for (const [name, make] of SAMPLES) {
    const ws = layoutWires(make());
    const segs = ws.flatMap((w, i) => w.points.slice(1).map((b, k) => ({ i, a: w.points[k]!, b })));
    for (const p of segs) for (const q of segs) {
      if (p.i >= q.i) continue;
      for (const [u, v] of [['x', 'y'], ['y', 'x']] as const) {
        if (Math.abs(p.a[u] - p.b[u]) > 0.5 || Math.abs(q.a[u] - q.b[u]) > 0.5 || Math.abs(p.a[u] - q.a[u]) >= 8) continue;
        const over = Math.min(Math.max(p.a[v], p.b[v]), Math.max(q.a[v], q.b[v])) - Math.max(Math.min(p.a[v], p.b[v]), Math.min(q.a[v], q.b[v]));
        assert.ok(over <= 20, `${name}: ${ws[p.i]!.from}→${ws[p.i]!.to} と ${ws[q.i]!.from}→${ws[q.i]!.to} が重なる`);
      }
    }
  }
});

test('D0109-AC-05: 全体が 80% 以上で入るなら全体を見せ（100% より大きくはしない）、入らないなら 100% で「始まり」を上に出す', () => {
  const start = { x: 200, y: 0, w: 100, h: 40 };
  const small = openView({ x: 0, y: 0, w: 500, h: 400 }, start, { w: 1000, h: 800 });
  assert.equal(small.z, 1);
  assert.deepEqual([small.x, small.y >= 0], [250, true], '真ん中に置く');
  const near = openView({ x: 0, y: 0, w: 500, h: 880 }, start, { w: 1000, h: 800 });
  assert.ok(near.z >= 0.8 && near.z < 1, `${near.z}`);
  assert.ok(near.y >= 0 && near.y + 880 * near.z <= 800, '上下とも入る');
  const long = openView({ x: 0, y: 0, w: 500, h: 3000 }, start, { w: 1000, h: 800 });
  assert.equal(long.z, 1);
  const top = start.y * long.z + long.y;
  assert.ok(top >= 0 && top < 80, `始まりは上に出る（${top}）`);
  const wide = openView({ x: 0, y: 0, w: 4000, h: 3000 }, { x: 200, y: 0, w: 100, h: 40 }, { w: 1000, h: 800 });
  assert.equal(wide.z, 1);
  const left = 200 + wide.x;
  assert.ok(left >= 0 && left + 100 <= 1000, '横にも入らないときも、始まりは見える');
});

test('D0109-AC-05（画面で見つけた不具合）：横に入りきらない狭い面でも、最初の段がまるごと見え、図の左に空きを残さない', () => {
  const m = seven(), b = boundsOf(m, layoutWires(m)), first = blockRect(m, m.stages[0]!.id);
  for (const w of [504, 600, 680, 800]) {
    const v = openView(b, blockRect(m, 'start'), { w, h: 306 });
    assert.equal(v.z, 1, `幅 ${w}`);
    assert.ok(first.x + v.x >= 0 && first.x + first.w + v.x <= w, `幅 ${w}：最初の段が ${first.x + v.x}〜${first.x + first.w + v.x}`);
    assert.ok(b.x + v.x <= 14 + 1e-9, `幅 ${w}：左の空きが ${b.x + v.x}`);
  }
});

test('D0109-AC-05: 段が 7 つの見本は、1440 × 900 で開いたときの面（幅 892・高さ 830）に 100% で入る', () => {
  const m = seven(), b = boundsOf(m, layoutWires(m));
  assert.equal(openView(b, blockRect(m, 'start'), { w: 892, h: 830 }).z, 1, JSON.stringify(b));
});

test('D0109-AC-09: 次の段と分岐のケーブルは、相手の上の縁に真上から入る', () => {
  for (const [name, make] of SAMPLES) {
    const m = make();
    for (const w of layoutWires(m)) {
      if (w.kind === 'return') continue;
      const r = blockRect(m, w.to);
      assert.equal(tip(w).y, r.y - 16, `${name}: ${w.from}→${w.to} はコンセントの面で止まる`);
      assert.ok(tip(w).x > r.x && tip(w).x < r.x + r.w);
      assert.ok(Math.abs(before(w).x - tip(w).x) < 1e-6 && before(w).y < tip(w).y, '真上から');
    }
  }
});

test('D0109-AC-09: 2 本以上入るときは、コンセントが横に 26px ずつ並ぶ', () => {
  const m = seven(), xs = layoutWires(m).filter((w) => w.to === 'end').map((w) => tip(w).x).sort((a, b) => a - b);
  assert.equal(xs.length, 3);
  assert.deepEqual([xs[1]! - xs[0]!, xs[2]! - xs[1]!], [26, 26]);
});

test('D0109-AC-10: 差し戻しのケーブルは、右の側面から出て、戻す先の右の側面に入る', () => {
  const m = chain();
  Object.assign(m.stages[2]!, { onFail: 'a', check: { on: true, verdict: true, command: '', maxRetries: 2 } });
  const w = layoutWires(m).find((x) => x.kind === 'return')!, c = blockRect(m, 'c'), a = blockRect(m, 'a');
  assert.deepEqual(w.points[0], { x: c.x + c.w, y: c.y + c.h / 2 });
  assert.deepEqual(tip(w), { x: a.x + a.w + 16, y: a.y + a.h / 2 });
  assert.ok(before(w).x > tip(w).x && before(w).y === tip(w).y, '右から左へ入る');
  assert.equal(passes(w.points, blockRect(m, 'b')), false);
});

test('D0109-AC-10: 右がほかのブロックでふさがっているときは、左を通る', () => {
  const m = chain(), z = blockSize('research');
  Object.assign(m.stages[2]!, { onFail: 'a', check: { on: true, verdict: true, command: '', maxRetries: 2 } });
  // a と c の右の側面に、すき間なくほかのブロックを置く
  m.stages.push(stage('wa', 'research', 100 + z.w + 10, 200), stage('wc', 'research', 100 + z.w + 10, 600));
  const w = layoutWires(m).find((x) => x.kind === 'return')!, c = blockRect(m, 'c'), a = blockRect(m, 'a');
  assert.deepEqual(w.points[0], { x: c.x, y: c.y + c.h / 2 });
  assert.deepEqual(tip(w), { x: a.x - 16, y: a.y + a.h / 2 });
  for (const id of ['b', 'wa', 'wc']) assert.equal(passes(w.points, blockRect(m, id)), false, id);
});

test('D0109-AC-10: 並列の枠の中の段へ戻すときは、枠の右の側面に入る（枠の中のほかの段の上を通らない）', () => {
  const m = seven(), w = layoutWires(m).find((x) => x.kind === 'return' && x.to === byName(m, 'flow').id)!, f = m.frames[0]!;
  assert.deepEqual(tip(w), { x: f.x + f.w + 16, y: f.y + f.h / 2 });
});

test('D0109-AC-11: 横に並んだコンセントのどこで離しても、そのブロックに差さる。どこにも当たらなければ差さらない', () => {
  const m = seven(), ws = layoutWires(m), r = blockRect(m, 'end');
  const xs = ws.filter((w) => w.to === 'end').map((w) => tip(w).x).sort((a, b) => a - b), y = r.y - 16 + 6;
  for (const x of [xs[0]! - 10, xs[0]!, (xs[0]! + xs[1]!) / 2, xs[1]!, (xs[1]! + xs[2]!) / 2, xs[2]!, xs[2]! + 10]) assert.equal(dropTarget(m, ws, { x, y }, 0), 'end', `x=${x}`);
  assert.equal(dropTarget(m, ws, { x: xs[2]! + 12 + 30, y }, 8), null);
  assert.equal(dropTarget(m, ws, { x: xs[1]!, y: r.y - 50 }, 8), null, '上の段との間の、何も無い所');
});

test('D0109-AC-11: 何も差さっていないコンセントは、ブロックの上の縁の真ん中。その上で離すと差さる', () => {
  const m = chain();
  m.stages.push(stage('n', 'code', 600, 400));
  const r = blockRect(m, 'n'), ws = layoutWires(m);
  assert.equal(dropTarget(m, ws, { x: centerX(r), y: r.y - 16 + 6 }, 0), 'n');
  assert.equal(dropTarget(m, ws, { x: r.x - 9, y: r.y + r.h / 2 }, 0), null, '左にはもう無い');
  assert.equal(dropTarget(m, ws, { x: centerX(r), y: r.y + r.h / 2 }, 0), 'n');
});

test('D0109-AC-09: 分岐のケーブルは、ひし形の角から出る（真下・右・左）', () => {
  const m = seven(), t = blockRect(m, byName(m, 'triage').id), from = Object.fromEntries(layoutWires(m).filter((w) => w.kind === 'route').map((w) => [w.label!, w.points[0]!]));
  assert.deepEqual(from['図'], { x: centerX(t), y: t.y + t.h });
  assert.deepEqual(from['仕様'], { x: t.x + t.w, y: t.y + t.h / 2 });
  assert.deepEqual(from['どちらでもない'], { x: t.x, y: t.y + t.h / 2 });
});

test('D0109-AC-04: 新しいパイプは「始まり」が上、「終わり」が下', () => {
  const m = newPipe('n');
  assert.equal(m.start.x, m.end.x);
  assert.ok(m.end.y > m.start.y + TERMINAL_SIZE.h);
});
