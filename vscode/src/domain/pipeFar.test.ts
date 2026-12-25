// 俯瞰の図（D0110）：行き先の帯に入る段・名前の折り返し・駅と名前と帯の名前が重ならないこと。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameOf, newPipe, pipeFromFiles, toLayout, toToml } from './pipeModel.ts';
import type { PipeModel, Rect } from './pipeModel.ts';
import { blockRect, layoutWires } from './pipeWires.ts';
import { bandsOf, farMap, wrapName } from './pipeFar.ts';
import type { FarMap } from './pipeFar.ts';
import { EXAMPLE_DATA } from './exampleData.ts';
import { exampleModel } from './pipeExamples.ts';
import { byName, chain, overlaps, seven } from '../test/downFixtures.ts';

const load = (toml: string): PipeModel => pipeFromFiles('p', toml, {}, null);
const stageToml = (name: string, more = '', label = name): string => `[[stages]]\nname = "${name}"\nlabel = "${label}"\noutput = "${name}.md"\nprompt = "x"\n${more}\n`;
const HEAD = '[pipe]\nkind = "linear"\nlabel = "x"\n';
const line = (n: number): PipeModel => load(HEAD + Array.from({ length: n }, (_, i) => stageToml(`s${i + 1}`, i === 1 ? 'review = true' : '', `${i + 1} 番目の長い名前の段`)).join(''));
/** 行き先が 3 つあり、2 つが同じ段で落ち合う */
const three = (): PipeModel => load(HEAD
  + stageToml('triage', '[stages.routes]\n"図" = "a1"\n"仕様" = "b1"\n"直し" = "c1"\n"どちらでもない" = "end"', '依頼の仕分け')
  + stageToml('a1', '', 'ソースの調査') + stageToml('a2', 'next = "join"', '図とソースの突き合わせ')
  + stageToml('b1', '', '仕様の突き合わせ') + stageToml('b2', 'next = "join"\n[stages.check]\nverdict = true\non_fail = "b1"', 'ルーブリックの審査')
  + stageToml('c1', 'next = "end"', 'テストを先に書く')
  + stageToml('join', '', '報告をまとめる'));
/** 段が 14 ある、行き先 3 つのパイプ（Figma の絵の見本と同じ形） */
const fourteen = (): PipeModel => {
  const back = (to: string): string => `[stages.check]\nverdict = true\non_fail = "${to}"`, docs = 'access = "docs"\ndocs_dir = "d"';
  return load(HEAD
    + stageToml('triage', '[stages.routes]\n"図" = "survey"\n"仕様" = "spec"\n"直し" = "find"\n"どちらでもない" = "end"', '依頼の仕分け')
    + stageToml('survey', 'review = true', 'ソースの調査') + stageToml('flow', `${docs}\ngroup = "g"`, 'フロー図') + stageToml('seq', `${docs}\ngroup = "g"`, 'シーケンス図')
    + stageToml('verify', back('flow'), '図とソースの突き合わせ') + stageToml('fin', `${docs}\nnext = "report"`, '図の仕上げ')
    + stageToml('spec', '', '仕様の突き合わせ') + stageToml('judge', back('spec'), 'ルーブリックの審査') + stageToml('rew', `${docs}\nnext = "report"`, '仕様の書き直し')
    + stageToml('find', '', '直す所の調査') + stageToml('tst', '', 'テストを先に書く') + stageToml('impl', '', '実装') + stageToml('chk', `next = "report"\n${back('impl')}`, 'テストで確かめる')
    + stageToml('report', '', '報告をまとめる'));
};
/** 行き先の中に、もう 1 つ仕分けがある */
const nested = (): PipeModel => load(HEAD
  + stageToml('t', '[stages.routes]\n"外" = "u"\n"別" = "z"', '仕分け') + stageToml('u', '[stages.routes]\n"内1" = "v"\n"内2" = "w"', '中の仕分け')
  + stageToml('v', 'next = "end"') + stageToml('w', 'next = "end"') + stageToml('z', 'next = "end"'));
const SAMPLES: [string, () => PipeModel][] = [
  ...EXAMPLE_DATA.map((e): [string, () => PipeModel] => [e.name, () => exampleModel(e, e.name)]),
  ['seven', seven], ['line12', () => line(12)], ['three', three], ['fourteen', fourteen], ['nested', nested],
];
const map = (m: PipeModel, z: number): FarMap => farMap(m, layoutWires(m), z);
const idOf = (m: PipeModel, n: string): string => byName(m, n).id;

test('D0110-AC-07: 帯に入るのは、その行き先からだけたどれる段。終わりへ行く行き先には帯が無い', () => {
  const m = three(), bands = bandsOf(m);
  assert.deepEqual(bands.map((b) => b.name), ['図', '仕様', '直し']);
  assert.deepEqual(bands.map((b) => [...b.ids].sort()), [['a1', 'a2'], ['b1', 'b2'], ['c1']].map((l) => l.map((n) => idOf(m, n)).sort()));
  assert.ok(bands.every((b) => !b.ids.includes(idOf(m, 'join'))), '2 つの行き先からたどれる段は、どの帯にも入れない');
});

test('D0110-AC-07: 並列の枠の段は、枠ごと帯に入る。同じ段へ行く 2 つの行き先には、帯を出さない', () => {
  const m = seven(), b = bandsOf(m)[0]!;
  assert.equal(b.name, '図');
  assert.deepEqual([...b.ids].sort(), [idOf(m, 'survey'), m.frames[0]!.id, idOf(m, 'verify')].sort());
  const same = load(HEAD + stageToml('t', '[stages.routes]\na = "s"\nb = "s"') + stageToml('s'));
  assert.deepEqual(bandsOf(same), []);
});

test('D0110-AC-07: 分岐の無いパイプには帯が無い。帯の中の仕分けには、内側の帯が付く', () => {
  assert.deepEqual(bandsOf(line(5)), []);
  assert.deepEqual(bandsOf(chain()), []);
  assert.deepEqual(bandsOf(newPipe('empty')), []);
  const m = nested(), by = new Map(bandsOf(m).map((b) => [b.name, b.ids]));
  assert.deepEqual([...by.get('外')!].sort(), ['u', 'v', 'w'].map((n) => idOf(m, n)).sort());
  assert.deepEqual(by.get('内2'), [idOf(m, 'w')]);
});

test('D0110-AC-06: 名前は、入れば 1 行、入らなければ文節で 2 行、それでも足りなければ末尾を「…」にする', () => {
  assert.deepEqual(wrapName('ソースの調査', 128, 2), ['ソースの調査']);
  assert.deepEqual(wrapName('図とソースの突き合わせ', 128, 2), ['図とソースの', '突き合わせ']);
  assert.deepEqual(wrapName('ルーブリックの審査', 128, 2), ['ルーブリックの', '審査']);
  assert.deepEqual(wrapName('テストを先に書く', 100, 2), ['テストを', '先に書く']);
  const long = wrapName('とても長い名前を付けたので二行でも入りきらない段', 90, 2);
  assert.equal(long.length, 2);
  assert.match(long[1]!, /…$/);
  assert.ok(long.every((l) => [...l].length <= 6), long.join('/'));
  assert.deepEqual(wrapName('ルーブリックの審査', 60, 1), ['ルーブ…']);
  assert.deepEqual(wrapName('', 60, 2), ['']);
  for (const l of wrapName('コーヒーショップ', 62, 2)) assert.doesNotMatch(l, /^[ーッャュョ、。）」]/, '行の頭に来ない字');
});

test('D0110-AC-05: 段はすべて駅になり、人の確認は「確認」、並列の枠は「同時に」の札になる', () => {
  const m = seven(), f = map(m, 0.6);
  assert.deepEqual(f.stations.map((s) => s.id).sort(), m.stages.map((s) => s.id).sort());
  assert.deepEqual(f.stations.filter((s) => s.review).map((s) => s.id), m.stages.filter((s) => s.review).map((s) => s.id));
  assert.equal(f.frames.length, 1);
  assert.ok(f.stations.every((s) => s.box.w <= 70 && s.box.h <= 50), '小さな駅');
});

test('D0110-AC-03: 俯瞰の図を作っても、パイプの形は 1 文字も変わらない。駅は、ふだんのブロックの真ん中にある', () => {
  for (const [name, make] of SAMPLES) {
    const m = make(), before = [JSON.stringify(m), toToml(m), toLayout(m)];
    const f = map(m, 0.6);
    assert.deepEqual([JSON.stringify(m), toToml(m), toLayout(m)], before, name);
    for (const s of f.stations) {
      const r = blockRect(m, s.id), cx = (r.x + r.w / 2) * 0.6, cy = (r.y + r.h / 2) * 0.6;
      assert.ok(Math.abs(s.box.x + s.box.w / 2 - cx) < 0.01, `${name}：${s.id} の横`);
      // 枠の中の駅は、名前を下に置く分だけ上に寄る
      assert.ok(Math.abs(s.box.y + s.box.h / 2 - cy) <= (frameOf(m, m.stages.find((x) => x.id === s.id)!) ? r.h * 0.3 : 0.01), `${name}：${s.id} の縦`);
    }
  }
});

test('D0110-AC-04: 指している所が変わらないように、駅はふだんのブロックの四角でも押せる', () => {
  const m = seven();
  for (const z of [0.3, 0.6, 0.69]) for (const s of map(m, z).stations) {
    const r = blockRect(m, s.id), e = 0.001; // e は小数の誤差
    assert.ok(s.hit.x <= r.x * z + e && s.hit.y <= r.y * z + e && s.hit.x + s.hit.w >= (r.x + r.w) * z - e && s.hit.y + s.hit.h >= (r.y + r.h) * z - e);
  }
});

/** 駅・名前・帯の名前・札（重なってはいけないもの） */
const things = (f: FarMap): [string, Rect][] => [
  ...f.stations.flatMap((s): [string, Rect][] => [[`駅 ${s.label}`, s.box], [`名前 ${s.label}`, s.name.box], ...(s.review ? [[`確認 ${s.label}`, s.review] as [string, Rect]] : [])]),
  ...f.terms.map((t): [string, Rect] => [t.id, t.box]), ...f.bands.map((b): [string, Rect] => [`帯 ${b.name}`, b.tag]), ...f.frames.map((x): [string, Rect] => [`枠 ${x.name}`, x.tag]),
];
for (const [name, make] of SAMPLES) for (const z of [0.6, 0.4]) {
  test(`D0110-AC-08: 見本「${name}」の ${z * 100}% で、駅・名前・帯の名前・札が重ならない`, () => {
    const f = map(make(), z), list = things(f);
    list.forEach(([a, ra], i) => list.slice(i + 1).forEach(([b, rb]) => assert.equal(overlaps(ra, rb), false, `${a} と ${b} が重なる ${JSON.stringify([ra, rb])}`)));
  });
}

test('D0110-AC-08（画面で見つけた不具合）：いちばん引いた 30% でも、どの見本も、段の名前が、ほかの段の名前や駅に重ならない', () => {
  for (const [name, make] of SAMPLES) {
    const all = map(make(), 0.3).stations;
    for (const a of all) for (const b of all) if (a !== b) for (const [what, r] of [['駅', b.box], ['名前', b.name.box]] as const) assert.equal(overlaps(a.name.box, r), false, `${name}：${a.label} の名前が、${b.label} の${what}に重なる`);
  }
});

test('D0110-AC-07: 帯は、中の駅と名前をまるごと囲み、となりの帯や、帯の外の駅にかからない', () => {
  for (const [name, make] of SAMPLES) for (const z of [0.6, 0.4]) {
    const m = make(), f = map(m, z);
    for (const b of f.bands) for (const s of f.stations) {
      const outer = frameOf(m, m.stages.find((x) => x.id === s.id)!)?.id ?? s.id;
      for (const r of [s.box, s.name.box]) {
        if (b.ids.includes(outer)) assert.ok(r.x >= b.box.x && r.y >= b.box.y && r.x + r.w <= b.box.x + b.box.w && r.y + r.h <= b.box.y + b.box.h, `${name} ${z}：${s.label} が帯「${b.name}」に入る`);
        else assert.equal(overlaps(r, b.box), false, `${name} ${z}：${s.label} が帯「${b.name}」にかかる`);
      }
    }
    f.bands.forEach((a, i) => f.bands.slice(i + 1).forEach((b) => {
      if (a.ids.some((id) => b.ids.includes(id))) return; // 内側の帯
      assert.equal(overlaps(a.box, b.box), false, `${name} ${z}：帯「${a.name}」と「${b.name}」`);
    }));
  }
});

test('D0110-AC-07（画面で見つけた不具合）：帯のふちが、帯の外を通るケーブルの線に重ならない', () => {
  for (const [name, make] of [['seven', seven], ['fourteen', fourteen]] as const) for (const z of [0.6, 0.4]) {
    const f = map(make(), z), half = 5 * f.scale;
    for (const b of f.bands) for (const w of f.wires) if (w.kind !== 'return') w.points.slice(1).forEach((q, i) => {
      const p = w.points[i]!, up = Math.abs(p.x - q.x) < 1, y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y), x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x);
      if (up && y0 < b.box.y + b.box.h - 20 && y1 > b.box.y + 20) assert.ok(Math.abs(p.x - b.box.x) >= half, `${name} ${z}：帯「${b.name}」の左のふち（${p.x - b.box.x}）`);
      if (!up && x0 < b.box.x + b.box.w - 20 && x1 > b.box.x + 20) assert.ok(Math.abs(p.y - (b.box.y + b.box.h)) >= half, `${name} ${z}：帯「${b.name}」の下のふち（${p.y - b.box.y - b.box.h}）`);
    });
  }
});

test('D0110-AC-09: 帯の四角（ふだんの図の座標）は、中のブロックをまるごと囲む', () => {
  const m = three();
  for (const b of map(m, 0.6).bands) for (const id of b.ids) {
    const r = blockRect(m, id);
    assert.ok(r.x >= b.rect.x && r.y >= b.rect.y && r.x + r.w <= b.rect.x + b.rect.w && r.y + r.h <= b.rect.y + b.rect.h);
  }
});
