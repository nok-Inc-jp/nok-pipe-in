// 図（SVG）の動き（D0102 の AC-04〜08・AC-25）：玉（train）・線の塗り（fill）・光の面（glow）・動きなし（none）。
// renderFlowSvg の第 5 引数 opts（{ motion, retry, healed }）は、実装の段で型に入るまで、cast 越しに渡す（test/displayFixtures.ts の flowWith）。
// 赤の理由は「まだ描いていない」：玉・塗り・光の面の要素が SVG に無い／入る線に is-flowing が残っている。
// CSS（動く・止まる・隠れる）は panelHtmlMotion.test.ts、押したときの動きは panelScriptMotion.test.ts、heal は flowSvgHeal.test.ts が見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reasonNodeIds } from '../domain/pipelineView.ts';
import type { PipelineNode, PipelineView } from '../domain/pipelineView.ts';
import { buildPipelineView } from '../domain/pipelineView.ts';
import { snapshot } from '../test/fixtures.ts';
import { finishedView, loopSnapshot, runningSnapshot, runningView, viewAt, waitingView } from '../test/liveFixtures.ts';
import { gStage, groupView, runEntry } from '../test/groupFixtures.ts';
import { flowWith, attrOf, nodeGroup, numAttr, tagsWithClass } from '../test/displayFixtures.ts';
import type { FlowOpts } from '../test/displayFixtures.ts';
import { STALE_AFTER_SEC } from '../test/staleFixtures.ts';
import { renderFlowSvg } from './flowSvg.ts';

const svgWith = (view: PipelineView, opts?: FlowOpts, over: { nodes?: PipelineNode[]; stale?: number | null } = {}): string =>
  flowWith(over.nodes ?? view.nodes, new Set(reasonNodeIds(view)), over.stale ?? null, view.frames, opts);
const edgesOf = (svg: string): string[] => tagsWithClass(svg, 'line', 'edge');
const trainsOf = (svg: string): string[] => tagsWithClass(svg, 'line', 'train');
const coords = (tag: string): string => ['x1', 'y1', 'x2', 'y2'].map((n) => String(numAttr(tag, n))).join(',');
const glowsOf = (markup: string): string[] => tagsWithClass(markup, 'rect', 'glow');
/** 動いている段を 3 つ持つ並列の枠（draw）と、前後の段（survey・report）の図 */
function groupRunning(): { view: PipelineView; nodes: PipelineNode[] } {
  const stages = [gStage('survey'), gStage('a', 'draw'), gStage('b', 'draw'), gStage('c', 'draw'), gStage('report')];
  const view = groupView([runEntry('survey', 1)], { stages });
  const nodes = view.nodes.map((n) => (['a', 'b', 'c'].includes(n.id) ? { ...n, status: 'running' as const, runningSec: 12 } : n));
  return { view, nodes };
}
/** 設計（design）に最後の更新からの秒を足した節 */
const withQuiet = (nodes: PipelineNode[], quietSec: number | null): PipelineNode[] =>
  nodes.map((n) => (n.id === 'design' ? ({ ...n, quietSec } as PipelineNode) : n));

// ======== AC-04：train（段が 1 つ動いている開発フロー） ========

test('D0102-AC-04: train で、動いている段が 1 つの図に、玉の要素（line.train）がちょうど 1 つあり、動いている段 design の名前を持つ', () => {
  const trains = trainsOf(svgWith(runningView(83), { motion: 'train' }));
  assert.equal(trains.length, 1, JSON.stringify(trains));
  assert.equal(attrOf(trains[0]!, 'data-train'), 'design');
  assert.equal(attrOf(trains[0]!, 'pathLength'), '100', '線の長さによらず始まりから節の手前まで走る');
});

test('D0102-AC-04: 玉は、動いている段へ入る線と同じ座標（始まりから節の手前 2px まで）にあり、ほかの線の上には無い', () => {
  const view = runningView(83);
  const svg = svgWith(view, { motion: 'train' });
  const into = view.nodes.findIndex((n) => n.id === 'design') - 1;
  const edges = edgesOf(svg);
  assert.equal(edges.length, 10);
  const train = trainsOf(svg)[0];
  assert.ok(train !== undefined, '玉がある（まだ描いていない）');
  assert.equal(coords(train), coords(edges[into]!), '入る線と同じ座標');
  edges.forEach((e, i) => {
    if (i !== into) assert.notEqual(coords(train), coords(e), `${i} 本目の線の上には無い`);
  });
});

test('D0102-AC-04: 点の流れの破線のクラス is-flowing は、図のどこにも無い（入る線は普通の edge）', () => {
  const svg = svgWith(runningView(83), { motion: 'train' });
  assert.doesNotMatch(svg, /is-flowing/);
  assert.equal(edgesOf(svg).length, 10);
  for (const e of edgesOf(svg)) assert.equal(attrOf(e, 'class'), 'edge', e);
});

test('D0102-AC-04: 玉は線の後・節の前に描く（節が上に重なる）', () => {
  const svg = svgWith(runningView(83), { motion: 'train' });
  const train = svg.indexOf('class="train"');
  assert.ok(train >= 0, '玉がある（まだ描いていない）');
  assert.ok(svg.lastIndexOf('class="edge"', train) >= 0 && svg.indexOf('class="edge"') < train, '線のあと');
  assert.ok(train < svg.indexOf('<g class="node '), '節より前');
});

test('D0102-AC-04: svg.flow に data-motion が付く。opts を省くと train・arrow と同じ図になる', () => {
  const view = runningView(83);
  for (const motion of ['train', 'fill', 'none'] as const) {
    assert.match(svgWith(view, { motion }), new RegExp(`^<svg class="flow"[^>]* data-motion="${motion}"`), motion);
  }
  assert.equal(renderFlowSvg(view.nodes), flowWith(view.nodes, new Set(), null, [], { motion: 'train', retry: 'arrow' }), '既定は train・arrow');
  assert.equal(flowWith(view.nodes, new Set(), null, [], {}), flowWith(view.nodes, new Set(), null, [], { motion: 'train', retry: 'arrow' }));
});

test('D0102-AC-04: 止まっているかもの目安（data-quiet・data-stale-after）がある動いている段の玉には、節と同じ値の印の属性が付く', () => {
  const view = runningView(83);
  const nodes = withQuiet(view.nodes, 612);
  const svg = svgWith(view, { motion: 'train' }, { nodes, stale: STALE_AFTER_SEC });
  const train = trainsOf(svg)[0];
  assert.ok(train !== undefined, '玉がある（まだ描いていない）');
  assert.equal(attrOf(train, 'data-quiet'), '612');
  assert.equal(attrOf(train, 'data-stale-after'), '600');
  const group = /^<g [^>]*>/.exec(nodeGroup(svg, 'design'))?.[0] ?? '';
  assert.equal(attrOf(group, 'data-quiet'), '612', '節と同じ');
  for (const e of edgesOf(svg)) assert.doesNotMatch(e, /data-quiet|data-stale-after/, '入る線そのものには付けない');
});

// ======== AC-05：train（並列の枠の中で 3 段が動いている） ========

test('D0102-AC-05: train で、並列の枠の中で段が 3 つ動いていても、玉の要素はちょうど 1 つで、枠へ入る線の上にある', () => {
  const { view, nodes } = groupRunning();
  const svg = svgWith(view, { motion: 'train' }, { nodes });
  const trains = trainsOf(svg);
  assert.equal(trains.length, 1, `3 段が動いていても玉は 1 つ: ${JSON.stringify(trains)}`);
  assert.equal(attrOf(trains[0]!, 'data-train'), 'draw', '枠の名前');
  const box = /<rect class="frame-box"[^>]*>/.exec(svg)?.[0] ?? '';
  const entering = edgesOf(svg).find((e) => Math.abs(numAttr(e, 'y2') - (numAttr(box, 'y') - 2)) <= 2);
  assert.ok(entering !== undefined, '枠へ入る線がある');
  assert.equal(coords(trains[0]!), coords(entering), '枠へ入る線と同じ座標');
  assert.doesNotMatch(svg, /is-flowing/);
});

test('D0102-AC-05: 光の面は、動いている 3 段の節（枠の中）のそれぞれに 1 つずつ。動いていない節には無い', () => {
  const { view, nodes } = groupRunning();
  const svg = svgWith(view, { motion: 'train' }, { nodes });
  for (const id of ['a', 'b', 'c']) assert.equal(glowsOf(nodeGroup(svg, id)).length, 1, `${id} の節に光の面`);
  for (const id of ['survey', 'report']) assert.equal(glowsOf(nodeGroup(svg, id)).length, 0, `${id} の節には無い`);
  assert.equal(glowsOf(svg).length, 3);
});

// ======== AC-06：train（確認待ち・動いていない） ========

test('D0102-AC-06: 動いている段が無く確認待ちの確認の節がある図では、玉はその確認の節へ入る線の上に 1 つ', () => {
  const view = waitingView(40);
  const svg = svgWith(view, { motion: 'train' });
  const trains = trainsOf(svg);
  assert.equal(trains.length, 1);
  assert.equal(attrOf(trains[0]!, 'data-train'), 'review:requirements');
  const into = view.nodes.findIndex((n) => n.id === 'review:requirements') - 1;
  assert.equal(coords(trains[0]!), coords(edgesOf(svg)[into]!));
  assert.equal(glowsOf(svg).length, 0, '動いている段が無いので光の面は無い');
});

const NO_TRAIN: readonly (readonly [string, () => PipelineView])[] = [
  ['終わった', () => finishedView()],
  ['記録なし', () => buildPipelineView(snapshot())],
  ['待ち（動いている段も確認待ちも無い）', () => viewAt(loopSnapshot({ sendBack: 1 }))],
  ['始まりの時刻が読めない動いている段（経過が出ない）', () => viewAt(runningSnapshot({ omitAt: true }), 83)],
];
for (const [what, make] of NO_TRAIN) {
  test(`D0102-AC-06: ${what}図には、玉が無い（動いている段も確認待ちも無い）`, () => {
    const svg = svgWith(make(), { motion: 'train' });
    assert.equal(trainsOf(svg).length, 0);
    assert.doesNotMatch(svg, /is-flowing/);
  });
}

test('D0102-AC-06: 図の中の玉は、どの図でも 0 か 1（動いている段と確認待ちが同時にあっても 1 つ）', () => {
  const view = waitingView(40);
  const nodes = view.nodes.map((n) => (n.id === 'design' ? { ...n, status: 'running' as const, runningSec: 5 } : n));
  const trains = trainsOf(svgWith(view, { motion: 'train' }, { nodes }));
  assert.equal(trains.length, 1);
  assert.equal(attrOf(trains[0]!, 'data-train'), 'design', '動いている段が先');
});

// ======== AC-07：fill ========

/** 入る線の塗り：本線の線ごとに、座標 → fill 要素のタグ */
function fillsByEdge(svg: string): Map<string, string> {
  return new Map(tagsWithClass(svg, 'line', 'fill').map((t) => [coords(t), t]));
}
const dashLen = (tag: string): number => Number.parseFloat(attrOf(tag, 'stroke-dasharray') ?? 'NaN');

test('D0102-AC-07: fill で、動いている段の経過が 0・60・600 秒の図を描くと、入る線の塗りは 0 より大きく、秒が増えるほど長く、どれも線の全長（100）より短い', () => {
  const lens = [0, 60, 600].map((sec) => {
    const view = runningView(sec);
    const svg = svgWith(view, { motion: 'fill' });
    const runs = tagsWithClass(svg, 'line', 'fill').filter((t) => (attrOf(t, 'class') ?? '').split(/\s+/).includes('is-run'));
    assert.equal(runs.length, 1, `${sec} 秒：動いている段へ入る塗りは 1 本`);
    const into = view.nodes.findIndex((n) => n.id === 'design') - 1;
    assert.equal(coords(runs[0]!), coords(edgesOf(svg)[into]!), '入る線と同じ座標');
    assert.equal(attrOf(runs[0]!, 'data-fill'), String(sec), '経過の秒を持つ（スクリプトが 1 秒ごとに差を足す）');
    assert.equal(attrOf(runs[0]!, 'pathLength'), '100');
    return dashLen(runs[0]!);
  });
  for (const len of lens) assert.ok(len > 0 && len < 100, `0 より大きく全長より短い: ${len}`);
  assert.ok(lens[0]! < lens[1]! && lens[1]! < lens[2]!, `秒が増えるほど長い: ${lens.join(' < ')}`);
});

test('D0102-AC-07: 塗りの長さは fillRatio(秒) × 100（曲線の式は domain/runDisplay.ts の 1 か所）', async () => {
  const { needFunction, needModule } = await import('../test/needModule.ts');
  const mod = await needModule<Record<string, unknown>>(import.meta.url, '../domain/runDisplay.ts');
  const fillRatio = needFunction<(sec: number) => number>(mod, 'fillRatio', 'domain/runDisplay.ts');
  for (const sec of [0, 60, 600]) {
    const run = tagsWithClass(svgWith(runningView(sec), { motion: 'fill' }), 'line', 'fill').find((t) => /\bis-run\b/.test(attrOf(t, 'class') ?? ''));
    assert.ok(run !== undefined, `${sec} 秒：塗りがある（まだ描いていない）`);
    assert.ok(Math.abs(dashLen(run) - fillRatio(sec) * 100) < 0.05, `${sec} 秒: ${dashLen(run)} と ${fillRatio(sec) * 100}`);
  }
});

test('D0102-AC-07: 終わった段へ入る線は全部塗られ（is-full）、まだの段へ入る線は塗られない。たどり着いた確認の節・省いた確認へ入る線も全部塗る', () => {
  const view = runningView(83);
  const svg = svgWith(view, { motion: 'fill' });
  const edges = edgesOf(svg);
  const fills = fillsByEdge(svg);
  view.nodes.slice(1).forEach((node, i) => {
    const fill = fills.get(coords(edges[i]!));
    const reached = node.status === 'done' || node.status === 'failed' || node.status === 'skipped';
    if (reached) {
      assert.ok(fill !== undefined && /\bis-full\b/.test(attrOf(fill, 'class') ?? ''), `${node.id}（${node.status}）へ入る線は全部塗る: ${String(fill)}`);
      assert.equal(attrOf(fill, 'stroke-dasharray'), undefined, '全部塗る線は破線にしない');
    } else if (node.status === 'running') {
      assert.ok(fill !== undefined && /\bis-run\b/.test(attrOf(fill, 'class') ?? ''), `${node.id} は塗り進める`);
    } else {
      assert.equal(fill, undefined, `${node.id}（${node.status}）へ入る線は塗らない`);
    }
  });
  assert.ok(tagsWithClass(svg, 'line', 'fill').length >= 2, '塗りの線がある（まだ描いていない）');
});

test('D0102-AC-07: 終わった図の線はすべて全部塗られる。確認待ちの確認の節へ入る線も全部塗る', () => {
  const done = finishedView();
  const doneSvg = svgWith(done, { motion: 'fill' });
  const doneFills = fillsByEdge(doneSvg);
  edgesOf(doneSvg).forEach((e, i) => {
    const node = done.nodes[i + 1]!;
    if (node.status === 'pending') return;
    assert.match(attrOf(doneFills.get(coords(e)) ?? '', 'class') ?? '', /\bis-full\b/, `${node.id}`);
  });
  const waiting = waitingView(40);
  const waitSvg = svgWith(waiting, { motion: 'fill' });
  const into = waiting.nodes.findIndex((n) => n.id === 'review:requirements') - 1;
  const wf = fillsByEdge(waitSvg).get(coords(edgesOf(waitSvg)[into]!));
  assert.match(attrOf(wf ?? '', 'class') ?? '', /\bis-full\b/, '確認待ちの節へ入る線');
});

test('D0102-AC-07: fill では玉の要素は無い。塗りの要素は train では出ない', () => {
  assert.equal(trainsOf(svgWith(runningView(83), { motion: 'fill' })).length, 0);
  assert.equal(tagsWithClass(svgWith(runningView(83), { motion: 'train' }), 'line', 'fill').length, 0);
  assert.doesNotMatch(svgWith(runningView(83), { motion: 'fill' }), /is-flowing/);
});

test('D0102-AC-07: fill で並列の枠の中の段が動いているとき、枠へ入る線が塗り進む（is-run）', () => {
  const { view, nodes } = groupRunning();
  const svg = svgWith(view, { motion: 'fill' }, { nodes });
  const box = /<rect class="frame-box"[^>]*>/.exec(svg)?.[0] ?? '';
  const entering = edgesOf(svg).find((e) => Math.abs(numAttr(e, 'y2') - (numAttr(box, 'y') - 2)) <= 2);
  assert.ok(entering !== undefined);
  const fill = fillsByEdge(svg).get(coords(entering));
  assert.match(attrOf(fill ?? '', 'class') ?? '', /\bis-run\b/);
  assert.equal(trainsOf(svg).length, 0);
});

test('D0102-AC-07: fill でも光の面は動いている段の節に 1 つ出る（train と同じ）', () => {
  assert.equal(glowsOf(nodeGroup(svgWith(runningView(83), { motion: 'fill' }), 'design')).length, 1);
});

// ======== AC-08：none ========

test('D0102-AC-08: none で、動いている段のある図を描くと、玉・塗り進め・光の面の要素が無く、動いている節に「動いている」と経過の文字がある', () => {
  const svg = svgWith(runningView(83), { motion: 'none' });
  assert.equal(trainsOf(svg).length, 0);
  assert.equal(tagsWithClass(svg, 'line', 'fill').length, 0);
  assert.equal(glowsOf(svg).length, 0);
  assert.doesNotMatch(svg, /class="(train|fill|glow)\b/);
  assert.doesNotMatch(svg, /is-flowing/);
  const group = nodeGroup(svg, 'design');
  assert.match(group, /class="node-status"[^>]*>[^<]*動いている</);
  assert.match(group, /経過 <tspan class="elapsed" data-elapsed="83">1:23<\/tspan>/);
  assert.match(svg, /data-motion="none"/);
});

test('D0102-AC-08: none では、確認待ち・並列の枠の図にも玉・塗り・光の面が無い', () => {
  const { view, nodes } = groupRunning();
  for (const svg of [svgWith(waitingView(40), { motion: 'none' }), svgWith(view, { motion: 'none' }, { nodes })]) {
    assert.doesNotMatch(svg, /class="(train|fill|glow)\b/);
  }
});

test('D0102-AC-08: none の図の線は普通の edge のまま（本数は train と同じ）', () => {
  const view = runningView(83);
  assert.equal(edgesOf(svgWith(view, { motion: 'none' })).length, 10);
  assert.equal(edgesOf(svgWith(view, { motion: 'train' })).length, 10);
});

// ======== 光の面（train・fill） ========

test('D0102-AC-04: 光の面は、動いている段の節の中に 1 つ、節の外形より大きく（外形の手前＝奥に）描く', () => {
  const group = nodeGroup(svgWith(runningView(83), { motion: 'train' }), 'design');
  const glows = glowsOf(group);
  assert.equal(glows.length, 1, '動いている段の節に光の面（まだ描いていない）');
  const shape = tagsWithClass(group, 'rect', 'shape')[0]!;
  assert.ok(numAttr(glows[0]!, 'x') < numAttr(shape, 'x') && numAttr(glows[0]!, 'width') > numAttr(shape, 'width'), '外形より大きい（左右）');
  assert.ok(numAttr(glows[0]!, 'y') < numAttr(shape, 'y') && numAttr(glows[0]!, 'height') > numAttr(shape, 'height'), '外形より大きい（上下）');
  assert.ok(group.indexOf('class="glow"') < group.indexOf('class="shape"'), '奥（先に描く）');
});

test('D0102-AC-04: 動いていない節（終わった・確認待ち）に光の面は付かない', () => {
  assert.equal(glowsOf(svgWith(finishedView(), { motion: 'train' })).length, 0);
  assert.equal(glowsOf(svgWith(waitingView(40), { motion: 'train' })).length, 0);
  const svg = svgWith(runningView(83), { motion: 'train' });
  assert.equal(glowsOf(svg).length, 1, '動いている段の 1 つだけ');
});

// ======== AC-25：止まっているかもの段では玉も光も出さない（CSS が隠す。ここは印の属性） ========

test('D0102-AC-25: 止まっているかもの目安が無い（null・quietSec が null）ときは、玉に印の属性が付かない（対照：目安があれば付く）', () => {
  const view = runningView(83);
  const marked = svgWith(view, { motion: 'train' }, { nodes: withQuiet(view.nodes, 612), stale: STALE_AFTER_SEC });
  assert.match(trainsOf(marked)[0] ?? '', /data-quiet="612"/, '対照：目安があれば付く（まだ描いていない）');
  for (const [nodes, stale] of [[withQuiet(view.nodes, 612), null], [withQuiet(view.nodes, null), STALE_AFTER_SEC], [view.nodes, STALE_AFTER_SEC]] as const) {
    const svg = svgWith(view, { motion: 'train' }, { nodes: [...nodes], stale });
    assert.equal(trainsOf(svg).length, 1, '玉は出る（隠すのは CSS と is-stale）');
    assert.doesNotMatch(trainsOf(svg)[0]!, /data-quiet|data-stale-after/);
  }
});

test('D0102-AC-25: 動いていない段に quietSec が入っていても、玉にも節にも印の属性は付かない', () => {
  const view = finishedView();
  const nodes = view.nodes.map((n) => ({ ...n, quietSec: 612 }) as PipelineNode);
  const svg = svgWith(view, { motion: 'train' }, { nodes, stale: STALE_AFTER_SEC });
  assert.doesNotMatch(svg, /data-quiet|data-stale-after/);
});

test('D0102-AC-25: 並列の枠の中の動いている段が目安を持つとき、枠へ入る玉にも同じ印の属性（動いている段の最初のもの）が付く', () => {
  const { view, nodes } = groupRunning();
  const marked = nodes.map((n) => (n.id === 'a' ? ({ ...n, quietSec: 700 } as PipelineNode) : n));
  const train = trainsOf(svgWith(view, { motion: 'train' }, { nodes: marked, stale: STALE_AFTER_SEC }))[0];
  assert.ok(train !== undefined, '玉がある（まだ描いていない）');
  assert.equal(attrOf(train, 'data-quiet'), '700');
  assert.equal(attrOf(train, 'data-stale-after'), '600');
});

// 並列の枠の図そのものの形は今のまま（玉・光の面を足すだけで、座標を動かさない）
test('D0102-AC-04: 玉・塗りを足しても節の座標は動かない（none の図と train の図で、節の外形の座標が同じ）', () => {
  const view = runningView(83);
  const rects = (svg: string): string[] => tagsWithClass(svg, 'rect', 'shape').map((t) => `${t}`);
  assert.deepEqual(rects(svgWith(view, { motion: 'train' })), rects(svgWith(view, { motion: 'none' })));
  assert.deepEqual(rects(svgWith(view, { motion: 'fill' })), rects(svgWith(view, { motion: 'none' })));
});
