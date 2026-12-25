// 道のり（D0111）の形：図の状態（PipelineView）から、段（駅）の並び・状態・回数・確認の札・並列の枠・差し戻しを作る。
// 図（flowSvg.ts）と同じ状態から取り、記録を読み直さない（2 つの見せ方で、形を決める計算を 2 組に分けない）。純粋（時計・vscode・node: を読まない）。
import { CHECK_NODE_PREFIX } from './pipelineView.ts';
import type { FrameView, NodeId, PipelineNode, PipelineView } from './pipelineView.ts';
import { healedNodes } from './retryTrace.ts';
import type { Stage } from './stage.ts';

/** 駅の状態。skipped は、終わった実行で 1 度も流れていない段（通らなかった） */
export type StopState = 'pending' | 'running' | 'waiting' | 'done' | 'failed' | 'skipped';
/** 確認の札：これから・待っている・済んだ */
export type ReviewMark = 'todo' | 'waiting' | 'approved';

export interface TrackStop {
  stage: Stage;
  label: string;
  state: StopState;
  /** 流した回数（動いている分も数える）。まだなら 0 */
  round: number;
  /** 動いている段だけ、始まりからの経過秒。読めなければ null */
  runningSec: number | null;
  /** 動いている段だけ、段のログが最後に更新されてからの秒（D0021） */
  quietSec: number | null;
  /** 流した分の合計の時間と費用。1 度も流れていない・取れないときは null */
  durationSec: number | null;
  costUsd: number | null;
  /** この段の判定（検証）の不合格の回数 */
  fails: number;
  /** 不合格のあと、やり直して合格した */
  healed: boolean;
  /** 人の確認の札。確認の無い段・確認を聞かずに進んだ段は null */
  review: ReviewMark | null;
}

export type TrackItem = { kind: 'stop'; stop: TrackStop } | { kind: 'frame'; name: string; status: FrameView['status']; stops: TrackStop[] };

/** 差し戻し：不合格になった段から、やり直す段へ。自分をやり直す判定では from と to が同じ */
export interface TrackLoop {
  from: Stage;
  to: Stage;
  count: number;
}

export interface Track {
  items: TrackItem[];
  loops: TrackLoop[];
}

/** 開発フローの判定（検証の合否）の節 */
const VERDICT: NodeId = 'verdict';
const VERDICT_STAGE: Stage = 'test';
const NOT_STAGES: readonly NodeId[] = ['input', VERDICT, 'final'];
const isStageNode = (n: PipelineNode): boolean => !NOT_STAGES.includes(n.id) && !n.id.includes(':');

/** 終わった実行か。前の実行（archive）は、途中の記録でも、もう動かない（一覧の行と同じ見方）。 */
export const hasEnded = (view: PipelineView): boolean => view.final !== null || view.previous === true;

/** いま人の返事を待っている段。動いている段があるあいだ・終わったあとは null（帯・一覧と同じ見方）。 */
export function waitingStageOf(view: PipelineView): Stage | null {
  if (hasEnded(view) || view.runningStage !== null) return null;
  return view.reply?.stage ?? view.pendingReview?.stage ?? null;
}

/** 段の判定の節（開発フローの検証は verdict、パイプは check:<段>）。無ければ undefined。 */
function gateOf(view: PipelineView, stage: Stage): PipelineNode | undefined {
  return view.nodes.find((n) => (n.id === VERDICT ? stage === VERDICT_STAGE : n.id === `${CHECK_NODE_PREFIX}${stage}`));
}

function failsOf(view: PipelineView, stage: Stage, gate: PipelineNode | undefined): number {
  if (gate === undefined) return 0;
  if (gate.id === VERDICT) return view.sendBacks.length;
  return (view.checkResults?.[stage] ?? []).filter((r) => r.status === 'fail').length;
}

function stateOf(view: PipelineView, node: PipelineNode, gate: PipelineNode | undefined, fails: number, waiting: Stage | null): StopState {
  // 終わった実行に残った途中のログは、動いているとは見ない（最後まで通ったことがあれば済み、無ければ通らなかった）
  if (node.status === 'running') return !hasEnded(view) ? 'running' : node.metrics === null ? 'skipped' : 'done';
  if (node.id === waiting) return 'waiting';
  if (node.status === 'failed') return 'failed';
  if (node.status === 'done') {
    if (gate?.status === 'failed') return 'failed';
    // 差し戻してやり直しているあいだは、前の検証はもう古い（図の判定の節と同じ）
    return gate?.status === 'pending' && fails > 0 && !hasEnded(view) ? 'pending' : 'done';
  }
  return hasEnded(view) ? 'skipped' : 'pending';
}

function reviewOf(view: PipelineView, stage: Stage, waiting: Stage | null): ReviewMark | null {
  if (stage === waiting) return 'waiting';
  const node = view.nodes.find((n) => n.id === `review:${stage}`);
  if (node === undefined || node.status === 'skipped') return null;
  return node.status === 'done' ? 'approved' : 'todo';
}

/** いま動いているログの名前にある回数。state.json にまだ前の回が載っていないときのため。無ければ 1 */
function attemptOf(view: PipelineView, stage: Stage): number {
  const source = view.terminal.source?.stage === stage ? view.terminal.source : view.groupLogs?.[stage]?.source;
  return source?.attempt ?? 1;
}

function stopOf(view: PipelineView, node: PipelineNode, healed: ReadonlyMap<NodeId, number>, waiting: Stage | null): TrackStop {
  const stage = node.id;
  const gate = gateOf(view, stage);
  const fails = failsOf(view, stage, gate);
  const state = stateOf(view, node, gate, fails, waiting);
  const ran = view.stageTimes.find((t) => t.stage === stage)?.runs.length ?? (node.metrics === null ? 0 : 1);
  return {
    stage,
    label: node.label,
    state,
    round: state === 'running' ? Math.max(ran + 1, attemptOf(view, stage)) : ran,
    runningSec: state === 'running' ? (node.runningSec ?? null) : null,
    quietSec: state === 'running' ? (node.quietSec ?? null) : null,
    durationSec: node.metrics?.durationSec ?? null,
    costUsd: node.metrics?.costUsd ?? null,
    fails,
    healed: gate !== undefined && healed.has(gate.id),
    review: reviewOf(view, stage, waiting),
  };
}

/**
 * 差し戻し。回数は、不合格のうち、やり直しが始まったものの数。
 * 最後の不合格は、記録にやり直しがまだ載っていなくても、いま段が動いていればやり直しが始まっている。
 */
function loopsOf(view: PipelineView): TrackLoop[] {
  const loops: TrackLoop[] = [];
  const retrying = !hasEnded(view) && view.runningStage !== null;
  const back = view.sendBacks.filter((s, i) => s.sentBack || (retrying && i === view.sendBacks.length - 1));
  if (back.length > 0) loops.push({ from: VERDICT_STAGE, to: back[0]!.target, count: back.length });
  for (const node of view.nodes) {
    if (!node.id.startsWith(CHECK_NODE_PREFIX) || node.check == null) continue;
    const stage = node.id.slice(CHECK_NODE_PREFIX.length);
    const results = view.checkResults?.[stage] ?? [];
    const fails = results.filter((r) => r.status === 'fail').length;
    const count = results.at(-1)?.status === 'fail' && !retrying ? fails - 1 : fails;
    if (count > 0) loops.push({ from: stage, to: node.check.onFail ?? stage, count });
  }
  return loops;
}

/** 確認の記録が無いまま先の段へ進んだところは、確認を聞かれていない。札を外す（いま先の段が動いていて、記録にまだ載っていないときも）。 */
function dropPassedReviews(stops: readonly TrackStop[]): void {
  stops.forEach((s, i) => {
    if (s.review === 'todo' && stops.slice(i + 1).some((later) => later.state !== 'pending' && later.state !== 'skipped')) s.review = null;
  });
}

/** 道のり。段が 1 つも分からない記録（記録なし・段の情報の無い古いパイプ）は null。 */
export function buildTrack(view: PipelineView): Track | null {
  if (view.noRecords !== null) return null;
  const nodes = view.nodes.filter(isStageNode);
  if (nodes.length === 0) return null;
  const healed = healedNodes(view);
  const waiting = waitingStageOf(view);
  const frameOf = new Map((view.frames ?? []).flatMap((f) => f.members.map((m) => [m, f] as const)));
  const items: TrackItem[] = [];
  let open: { frame: FrameView; stops: TrackStop[] } | null = null;
  for (const node of nodes) {
    const stop = stopOf(view, node, healed, waiting);
    const frame = frameOf.get(node.id);
    if (frame === undefined) {
      open = null;
      items.push({ kind: 'stop', stop });
    } else if (open !== null && open.frame === frame) {
      open.stops.push(stop);
    } else {
      open = { frame, stops: [stop] };
      items.push({ kind: 'frame', name: frame.name, status: frame.status, stops: open.stops });
    }
  }
  const track = { items, loops: loopsOf(view) };
  dropPassedReviews(trackStops(track));
  return track;
}

/** 道のりの駅を、枠をほどいて並べる（一覧の行の、段の数だけ区切った棒に使う）。 */
export function trackStops(track: Track): TrackStop[] {
  return track.items.flatMap((i) => (i.kind === 'stop' ? [i.stop] : i.stops));
}
