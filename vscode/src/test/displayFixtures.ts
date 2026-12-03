// 実行パネルの表示の設定（D0102）のテストで使う、見本の記録と小さな補助。
// 見本：開発フローの 1 回不合格 → 合格・不合格で終わる・不合格のあと動いている、パイプの 2 段で合わせて 3 回不合格 → 合格、
// attempt の無い古い記録、名前に悪い文字（<img src=x onerror=alert(1)>"）を持つ記録。どれも文字や写しを作るだけで、ファイルには書かない。
// まだ無い引数（renderFlowSvg の opts・renderViewBody の display など）は、型に入るまで cast 越しに渡す。
import { buildPipelineView } from '../domain/pipelineView.ts';
import type { PipelineNode, PipelineView, WorkDirSnapshot } from '../domain/pipelineView.ts';
import { summarizeRun } from '../domain/runList.ts';
import type { RunListView, RunRow } from '../domain/runList.ts';
import { renderFlowSvg } from '../view/flowSvg.ts';
import { renderPanelHtml, renderViewBody } from '../view/panelHtml.ts';
import { checkEntry, runEntry, stageDef } from './checkFixtures.ts';
import { snapshot, stageRunEntry, stateJson } from './fixtures.ts';
import { clockAt } from './liveFixtures.ts';
import { failVerdict, passVerdict } from './reasonFixtures.ts';
import { summarizeInput } from './staleFixtures.ts';

/** 悪い名前（要件 NFR-04：タグと、引用符を抜ける文字を含む） */
export const HOSTILE_NAME = '<img src=x onerror=alert(1)>"';

export type Motion = 'train' | 'fill' | 'none';
export type Retry = 'arrow' | 'heal';
export interface Display {
  motion: Motion;
  retry: Retry;
}
export const MOTIONS: readonly Motion[] = ['train', 'fill', 'none'];
export const RETRIES: readonly Retry[] = ['arrow', 'heal'];
/** 6 つの組み合わせ */
export const COMBOS: readonly Display[] = MOTIONS.flatMap((motion) => RETRIES.map((retry) => ({ motion, retry })));
export const label = (d: Display): string => `${d.motion}・${d.retry}`;

/** renderFlowSvg の opts（設計の FlowOptions。healed は healedNodes の結果をそのまま渡す） */
export interface FlowOpts {
  motion?: Motion;
  retry?: Retry;
  healed?: ReadonlyMap<string, number>;
}
type FlowWith = (
  nodes: PipelineNode[],
  pickable?: ReadonlySet<string>,
  staleAfterSec?: number | null,
  frames?: PipelineView['frames'],
  opts?: FlowOpts,
) => string;
type BodyWith = (view: PipelineView, list?: RunListView | null, staleAfterSec?: number | null, display?: Display) => string;
type PanelWith = (view: PipelineView, nonce: string, list?: RunListView | null, staleAfterSec?: number | null, display?: Display) => string;

/** opts（第 5 引数）を渡せる renderFlowSvg。 */
export const flowWith = renderFlowSvg as unknown as FlowWith;
/** display（第 4 引数）を渡せる renderViewBody。 */
export const bodyWith = renderViewBody as unknown as BodyWith;
/** display（第 5 引数）を渡せる renderPanelHtml。 */
export const panelWith = renderPanelHtml as unknown as PanelWith;

/** 本体の文字から、図（svg.flow）だけを取り出す。 */
export function svgOfBody(body: string): string {
  const m = /<svg class="flow"[\s\S]*?<\/svg>/.exec(body);
  if (m === null) throw new Error('本体に <svg class="flow"> が無い');
  return m[0];
}

/** svg の中の開始タグ <tag …> のうち、class に cls（1 語）を持つもの。 */
export function tagsWithClass(markup: string, tag: string, cls: string): string[] {
  return [...markup.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))]
    .map((m) => m[0])
    .filter((t) => (/\bclass="([^"]*)"/.exec(t)?.[1] ?? '').split(/\s+/).includes(cls));
}
/** 開始タグの属性の値（無ければ undefined） */
export const attrOf = (tagText: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tagText)?.[1];
/** 数の属性（無ければ NaN） */
export const numAttr = (tagText: string, name: string): number => Number(attrOf(tagText, name) ?? Number.NaN);
/** 節 id の <g class="node …" data-node="id">…</g>（節の中に <g> は入れ子にならない）。無ければ空。 */
export const nodeGroup = (svg: string, id: string): string =>
  new RegExp(`<g class="node [^"]*" data-node="${id}"[^>]*>[\\s\\S]*?</g>`).exec(svg)?.[0] ?? '';
/** svg の中の <text> のうち、クラスに cls を持つものの {属性, 中身} */
export function textsWithClass(markup: string, cls: string): { attrs: string; inner: string }[] {
  return [...markup.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
    .map((m) => ({ attrs: m[1]!, inner: m[2]! }))
    .filter((e) => new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"`).test(e.attrs));
}
export const plain = (text: string): string => text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// ---- 開発フローの見本 ----

export type Outcome = 'PASSED' | 'TEST_FAILED' | 'STAGE_ERROR' | 'STOPPED_BY_HUMAN' | 'BLOCKED';

/**
 * 開発フローの記録。検証が fails 回不合格になる。final が PASSED ならそのあと実装 → 検証 → 合格。
 * ほかの final は、不合格のあとそのまま終わる。oldShape なら attempt の無い古い形（実装の attempt も判定の attempt も無い）。
 */
export function devSnapshot(p: { fails: number; final: Outcome; oldShape?: boolean; name?: string }): WorkDirSnapshot {
  const at = (n: number): number | null => (p.oldShape === true ? null : n);
  const runs: object[] = [stageRunEntry({ stage: 'requirements', seq: 1 })];
  let seq = 2;
  for (let a = 1; a <= p.fails; a++) {
    runs.push(stageRunEntry({ stage: 'implement', seq: seq++, attempt: at(a) }));
    runs.push(stageRunEntry({ stage: 'test', seq: seq++, attempt: at(a) }));
    runs.push(failVerdict({ attempt: at(a), summary: '不合格', failures: [{ criterion: 'AC-01', detail: `x${a}` }] }));
  }
  if (p.final === 'PASSED') {
    const a = p.fails + 1;
    runs.push(stageRunEntry({ stage: 'implement', seq: seq++, attempt: at(a) }));
    runs.push(stageRunEntry({ stage: 'test', seq: seq++, attempt: at(a) }));
    runs.push(passVerdict(at(a)));
  }
  return snapshot({
    stateJson: stateJson({ runs, final: p.final, ...(p.name === undefined ? {} : { name: p.name }) }),
    artifacts: { '00_input.md': 'メモ' },
  });
}

// ---- パイプの見本 ----

const SELF3 = { on_fail: null, max_retries: 3 };
export type PipeResults = Readonly<Record<string, readonly ('fail' | 'pass')[]>>;

/**
 * パイプの記録。results は 段の名前 → その段の判定の結果（古い順）。段は results の鍵の順で、どれも自分をやり直す判定（上限 3）を持つ。
 * 例：{ a: ['fail', 'fail', 'pass'], b: ['fail', 'pass'] } は、2 段で合わせて 3 回不合格のあと合格。oldShape なら判定の attempt が無い古い形。
 */
export function pipeSnapshot(p: { results: PipeResults; final: Outcome | null; oldShape?: boolean; name?: string }): WorkDirSnapshot {
  const runs: object[] = [];
  let seq = 1;
  for (const [stage, list] of Object.entries(p.results)) {
    list.forEach((status, i) => {
      runs.push(runEntry(stage, seq++));
      runs.push(checkEntry({ stage, status, ...(p.oldShape === true ? {} : { attempt: i + 1 }) }));
    });
  }
  return snapshot({
    stateJson: stateJson({
      runs,
      pipe: 'p',
      stages: Object.keys(p.results).map((name) => stageDef({ name, check: SELF3 })),
      ...(p.final === null ? {} : { final: p.final }),
      ...(p.name === undefined ? {} : { name: p.name }),
    }),
    artifacts: { '00_input.md': 'メモ' },
  });
}

/** 2 段で合わせて 3 回不合格のあと合格（AC-18） */
export const PIPE_THREE_FAILS: PipeResults = { a: ['fail', 'fail', 'pass'], b: ['fail', 'pass'] };

// ---- 図の状態・一覧の行 ----

export const viewOfSnap = (snap: WorkDirSnapshot, sec = 0): PipelineView => buildPipelineView(snap, clockAt(sec));

/** 記録の写しから、本物の summarizeRun で作った一覧の行。key は一覧の行の目印（既定 here|）。 */
export function rowOfSnap(snap: WorkDirSnapshot, key = 'here|', sec = 0): RunRow {
  return summarizeRun(summarizeInput(snap, { key }), clockAt(sec));
}
