// 前の版（左から右）の並びを引き取る（D0109）：順番と種類はそのまま、位置だけを縦に並べ直す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameOf, orderStages, pipeFiles, pipeFromFiles } from './pipeModel.ts';
import type { PipeModel } from './pipeModel.ts';
import { downward } from './pipeLegacy.ts';
import { judgeExternal } from './pipeExternal.ts';
import { readVersion } from '../app/pipeVersions.ts';
import { byName, names, rectOf, seven } from '../test/downFixtures.ts';

/** 前の版が書いた layout.json の形（横の位置。手で動かして、順番と関係のない高さにしてある） */
const SIDEWAYS = JSON.stringify({
  stages: Object.fromEntries(['triage', 'survey', 'flow', 'seq', 'verify', 'spec', 'judge'].map((n, i) => [n, { x: 200 + i * 310, y: [900, 20, 400, 520, 60, 700, 10][i], kind: n === 'survey' ? 'tests' : undefined }])),
  frames: { g: { x: 790, y: 360, w: 600, h: 300 } }, start: { x: 20, y: 900 }, end: { x: 2600, y: 30 },
}, null, 2);

test('D0109-AC-19: 前の版の layout.json があるパイプを開くと、順番とブロックの種類はそのままで、位置だけを縦に並べ直す', () => {
  const files = pipeFiles(seven());
  const m = pipeFromFiles('seven', files['pipe.toml']!, files, SIDEWAYS), plain = seven();
  assert.deepEqual(names(orderStages(m)), names(orderStages(plain)));
  assert.equal(byName(m, 'survey').kind, 'tests', '手で選んだ種類は残る');
  assert.ok(rectOf(byName(m, 'verify')).y > rectOf(byName(m, 'survey')).y, '縦に並ぶ');
  assert.ok(m.end.y > rectOf(byName(m, 'verify')).y);
  assert.equal(frameOf(m, byName(m, 'flow'))?.name, 'g');
});

test('D0109-AC-19: 開くたびに同じ形になり、外の変更とは見なさない（「保存していない変更」にならない）', () => {
  const files = pipeFiles(seven()), open = (): PipeModel => pipeFromFiles('seven', files['pipe.toml']!, files, SIDEWAYS);
  assert.deepEqual(open(), open());
  assert.equal(judgeExternal(open(), open(), false), 'none');
});

test('D0109-AC-20: 前の版で保存したパイプを開いてそのまま保存すると、pipe.toml と prompts/ は 1 文字も変わらない', () => {
  const files = pipeFiles(seven());
  const again = pipeFiles(pipeFromFiles('seven', files['pipe.toml']!, files, SIDEWAYS));
  assert.deepEqual(Object.keys(again).sort(), Object.keys(files).sort());
  for (const k of Object.keys(files)) if (k !== 'layout.json') assert.equal(again[k], files[k], k);
});

test('D0109-AC-21: 新しい layout.json は、前の版が読む欄（stages の x・y、frames、start、end）に縦の位置を書かない', () => {
  const m = seven(), layout = JSON.parse(pipeFiles(m)['layout.json']!) as Record<string, Record<string, Record<string, unknown>>>;
  assert.deepEqual(Object.keys(layout).sort(), ['down', 'stages']);
  for (const [n, v] of Object.entries(layout.stages!)) assert.deepEqual(Object.keys(v), ['kind'], `${n}：前の版には、種類だけが見える`);
  const down = layout.down as unknown as { stages: Record<string, { x: number; y: number }>; frames: Record<string, object>; start: object; end: object };
  assert.deepEqual(down.stages.triage, { x: byName(m, 'triage').x, y: byName(m, 'triage').y });
  assert.deepEqual(Object.keys(down).sort(), ['end', 'frames', 'stages', 'start']);
});

test('D0109-AC-21: 新しい版は、書いた縦の位置をそのまま読み戻す', () => {
  const m = seven();
  Object.assign(byName(m, 'judge'), { x: 1230, y: 40 });
  Object.assign(m.end, { x: 700, y: 1500 });
  const files = pipeFiles(m), again = pipeFromFiles('seven', files['pipe.toml']!, files, files['layout.json']!);
  assert.deepEqual([byName(again, 'judge').x, byName(again, 'judge').y, again.end], [1230, 40, { x: 700, y: 1500 }]);
  assert.deepEqual(pipeFiles(again), files);
});

test('D0109-AC-20: 外で pipe.toml の並列の組が変わり、残っている位置と食い違うときは、pipe.toml のほうに合わせて並べ直す', () => {
  const files = pipeFiles(seven()), toml = files['pipe.toml']!.replace(/(name = "seq"[\s\S]*?)group = "g"\n/, '$1');
  const m = pipeFromFiles('seven', toml, files, files['layout.json']!);
  assert.equal(frameOf(m, byName(m, 'seq')), null);
  assert.doesNotMatch(pipeFiles(m)['pipe.toml']!.split('name = "seq"')[1]!.split('[[stages]]')[0]!, /group/);
});

/** 前の版が版として残した形（左から右。段の配列の並びは、置いた順のまま） */
function oldVersion(): PipeModel {
  const m = seven(), xs: Record<string, [number, number]> = { triage: [200, 100], survey: [510, 120], flow: [850, 100], seq: [850, 216], verify: [1130, 120], spec: [1440, 400], judge: [1750, 400] };
  for (const s of m.stages) [s.x, s.y] = xs[s.name]!;
  Object.assign(m.frames[0]!, { x: 820, y: 70, w: 274, h: 268 });
  m.start = { x: 20, y: 140 };
  m.end = { x: 2060, y: 140 };
  m.stages.reverse();
  delete (m as { flow?: string }).flow;
  return m;
}

test('D0109-AC-22: 履歴にある前の版で残した形を読み込むと、左から右の順番を引き継いで、縦に並べ直す', async () => {
  const text = JSON.stringify(oldVersion()), id = '1700000000000';
  const store = { list: async () => [`${id}.json`], read: async () => text, write: async () => {}, remove: async () => {} };
  const m = (await readVersion(store, 'seven', id))!;
  assert.deepEqual(names(orderStages(m)), ['triage', 'survey', 'flow', 'seq', 'verify', 'spec', 'judge']);
  assert.ok(rectOf(byName(m, 'verify')).y > rectOf(byName(m, 'survey')).y);
  assert.deepEqual(names(m.stages.filter((s) => frameOf(m, s))), ['flow', 'seq']);
  assert.equal(pipeFiles(m)['pipe.toml'], pipeFiles(seven())['pipe.toml']);
});

test('D0109-AC-22: 新しい版で残した形は、位置も順番もそのまま読み込む', () => {
  const m = seven();
  byName(m, 'judge').x = 4321;
  assert.deepEqual(downward(JSON.parse(JSON.stringify(m)) as PipeModel), m);
});
