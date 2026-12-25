// タブ「いま」（D0111）の中身：実行の状態から、いま見せるもの（確認する文書・していること・結果）を決める。純粋。
// 確認待ち・動いている・終わったの見分けは、道のり（runTrack.ts）と同じ見方を使う。
import { defaultArtifactName } from './artifacts.ts';
import type { PipelineView } from './pipelineView.ts';
import { finalWord } from './runList.ts';
import { buildTrack, hasEnded, trackStops, waitingStageOf } from './runTrack.ts';
import type { OutputItem } from './stageLog.ts';
import type { Stage } from './stage.ts';

/** やり直しの理由：検証の指摘・判定の指摘・人の修正の依頼 */
export interface NowReason {
  title: string;
  lines: string[];
}
/** していること 1 行：言葉（読む・書く …）と、相手（ファイル名など） */
export interface NowLine {
  verb: string;
  text: string;
}
export interface NowStage {
  stage: Stage;
  label: string;
  /** 何回目か（1 から） */
  round: number;
  lines: NowLine[];
}

export type NowView =
  | { kind: 'review'; stage: Stage; label: string; doc: string | null; approve: string }
  | { kind: 'running'; stages: NowStage[]; reason: NowReason | null }
  | { kind: 'done'; word: string; ok: boolean; reason: NowReason | null; doc: string | null }
  | { kind: 'idle'; doc: string | null };

/** 出す行の数（新しいほうから） */
export const NOW_LINES = 8;

/** 道具の名前 → 言葉。うまくいったかはログから分からないので「読んだ」とは書かない。 */
const VERBS: Readonly<Record<string, string>> = {
  Read: '読む',
  NotebookRead: '読む',
  Write: '書く',
  Edit: '直す',
  MultiEdit: '直す',
  NotebookEdit: '直す',
  Grep: '探す',
  Glob: '探す',
  Bash: 'コマンド',
};
const OTHER_VERB = '道具';

function linesOf(items: readonly OutputItem[]): NowLine[] {
  const lines: NowLine[] = [];
  for (const item of items) {
    if (item.kind !== 'tool') continue;
    if (Object.hasOwn(VERBS, item.tool)) lines.push({ verb: VERBS[item.tool]!, text: item.target ?? item.tool });
    else lines.push({ verb: OTHER_VERB, text: item.target === null ? item.tool : `${item.tool} ${item.target}` });
  }
  return lines.slice(-NOW_LINES);
}

function sendBackReason(view: PipelineView): NowReason | null {
  const last = view.sendBacks.at(-1);
  if (last === undefined) return null;
  const failures = last.failures.map((f) => (f.criterion === '' ? f.detail : `${f.criterion}：${f.detail}`));
  return { title: '検証の指摘', lines: [last.summary, ...failures].filter((l) => l !== '') };
}

/** いま不合格のままの、パイプの判定の理由。段の判定を先に見て、無ければほかの段の判定（前の段へ戻しているとき）。 */
function checkReason(view: PipelineView, stage: Stage | null): NowReason | null {
  const results = Object.entries(view.checkResults ?? {}).sort(([a], [b]) => Number(b === stage) - Number(a === stage));
  for (const [, list] of results) {
    const last = list.at(-1);
    if (last?.status === 'fail') return { title: '判定の指摘', lines: [last.summary, ...last.problems].filter((l) => l !== '') };
  }
  return null;
}

/** 2 回目からの段の、直前のやり直しの理由。 */
function retryReason(view: PipelineView, stage: Stage): NowReason | null {
  const fail = stage === 'implement' || stage === 'test' ? sendBackReason(view) : null;
  if (fail !== null) return fail;
  const check = checkReason(view, stage);
  if (check !== null) return check;
  const note = view.revisions.findLast((r) => r.stage === stage);
  return note?.feedback ? { title: '修正の依頼', lines: [note.feedback] } : null;
}

/** 終わった実行の、不合格のままの理由。 */
function finalReason(view: PipelineView): NowReason | null {
  if (view.final === 'PASSED') return null;
  const last = view.sendBacks.at(-1);
  if (last !== undefined) return last.sentBack ? null : sendBackReason(view);
  return checkReason(view, null);
}

function outputsOf(view: PipelineView, stage: Stage): readonly OutputItem[] {
  if (view.terminal.source?.stage === stage) return view.terminal.items;
  return view.groupLogs?.[stage]?.items ?? [];
}

/** 開発フローの記録か（判定の節 verdict があるのは開発フローだけ） */
const isDevView = (view: PipelineView): boolean => view.nodes.some((n) => n.id === 'verdict');

/**
 * 承認のボタンの文字。開発フローは段の並びが決まっているので次の段の名前を出す。
 * パイプは、分岐の行き先が記録から分からないので名前を出さない。
 */
export function approveLabel(view: PipelineView, stage: Stage): string {
  const track = buildTrack(view);
  const stops = track === null ? [] : trackStops(track);
  const at = stops.findIndex((s) => s.stage === stage);
  if (at < 0) return '承認して次へ進む';
  const next = stops[at + 1];
  if (next === undefined) return '承認して終える';
  return isDevView(view) ? `承認して${next.label}へ進む` : '承認して次へ進む';
}

/** 確かめる文書のファイル名。成果物の一覧にあるものだけ（無ければ null。中身は一覧から出すため）。 */
function reviewDoc(view: PipelineView, stage: Stage): string | null {
  const wanted = view.reply?.doc || view.pendingReview?.doc || '';
  const base = wanted.split(/[\\/]/).at(-1) ?? '';
  // 名前があるのに一覧に無いときは、別の文書を代わりに見せない（違う文書を読んで承認してしまうため）
  return view.artifacts.find((a) => (base === '' ? a.stage === stage : a.name === base))?.name ?? null;
}

export function buildNow(view: PipelineView): NowView {
  const waiting = waitingStageOf(view);
  if (waiting !== null) {
    return { kind: 'review', stage: waiting, label: view.stageLabels[waiting] ?? waiting, doc: reviewDoc(view, waiting), approve: approveLabel(view, waiting) };
  }
  if (hasEnded(view)) {
    const word = view.final === null ? '途中で終わった' : finalWord(view.final);
    return { kind: 'done', word, ok: view.final === 'PASSED', reason: finalReason(view), doc: defaultArtifactName(view.artifacts, null) };
  }
  if (view.runningStage !== null) {
    const track = buildTrack(view);
    const rounds = new Map((track === null ? [] : trackStops(track)).map((s) => [s.stage, s.round]));
    const stages = (view.runningStages ?? [view.runningStage]).map((stage) => ({
      stage,
      label: view.stageLabels[stage] ?? stage,
      round: Math.max(rounds.get(stage) ?? 1, 1),
      lines: linesOf(outputsOf(view, stage)),
    }));
    const again = stages.find((s) => s.round >= 2);
    return { kind: 'running', stages, reason: again === undefined ? null : retryReason(view, again.stage) };
  }
  return { kind: 'idle', doc: defaultArtifactName(view.artifacts, null) };
}
