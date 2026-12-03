// 失敗の跡（D0102）の元：検証の不合格の数・やり直しで合格した判定の節・一覧の跡の文。
// attempt を読まず、sendBacks と checkResults の並びだけで数えるので、attempt の無い古い記録でも同じになる。純粋（時計・vscode・node: を読まない）。
import { CHECK_NODE_PREFIX } from './pipelineView.ts';
import type { NodeId, PipelineView } from './pipelineView.ts';
import type { RunRow } from './runList.ts';

/** 1 つの段の判定の不合格の数。 */
function stageFails(view: PipelineView, stage: string): number {
  return (view.checkResults?.[stage] ?? []).filter((r) => r.status === 'fail').length;
}

/** 検証の不合格の数。開発フローは sendBacks の数、パイプは全部の段の判定の不合格の合計。 */
export function failCountOf(view: PipelineView): number {
  const results = view.checkResults ?? {};
  const pipe = Object.keys(results).reduce((sum, stage) => sum + stageFails(view, stage), 0);
  return view.sendBacks.length + pipe;
}

/** やり直しで合格した判定の節 → 不合格の数。最新の検証が合格でない節（まだ・不合格・やり直し中）は含めない。 */
export function healedNodes(view: PipelineView): Map<NodeId, number> {
  const healed = new Map<NodeId, number>();
  const verdict = view.nodes.find((n) => n.id === 'verdict');
  if (verdict !== undefined && verdict.status === 'done' && view.sendBacks.length > 0) healed.set('verdict', view.sendBacks.length);
  for (const node of view.nodes) {
    if (!node.id.startsWith(CHECK_NODE_PREFIX) || node.status !== 'done') continue;
    const fails = stageFails(view, node.id.slice(CHECK_NODE_PREFIX.length));
    if (fails > 0) healed.set(node.id, fails);
  }
  return healed;
}

/** 一覧の行の跡の文。不合格が 0 回なら null。 */
export function retryTraceText(row: RunRow): string | null {
  const n = row.fails ?? 0;
  if (n <= 0) return null;
  if (row.state === 'done' && row.result === '合格') return `${n}回失敗 → やり直しで合格`;
  if (row.state === 'done' && row.result === '不合格') return '検証で不合格';
  return `${n}回失敗`;
}
