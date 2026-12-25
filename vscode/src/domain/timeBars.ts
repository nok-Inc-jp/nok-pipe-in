// 「かかった時間」（D0111）：時系列のモデル（gantt.ts）から、段の実行と、人の確認を待った時間を 1 行ずつに並べる。純粋。
// 名前と時間を棒の上に出すので、時系列のような字の重なりが起きない。
import type { GanttBar, GanttModel } from './gantt.ts';

export interface TimeBar {
  kind: 'run' | 'wait';
  label: string;
  seconds: number;
  /** 棒の始まりと終わり。全体の長さに対する割合（0〜1） */
  start: number;
  end: number;
  failed: boolean;
  live: boolean;
}

export interface TimeBars {
  rows: TimeBar[];
  /** 省いた古い行の数 */
  omitted: number;
}

/** 出す行の数（新しいほうから）。全部は「図と出力」の時系列で見る */
const MAX_TIME_ROWS = 20;
const WAIT_LABEL = 'あなたの確認';

/** 行の表示名から回数を除いた、段の表示名。やり直しの行は「実装 2 回目」のように回数が付く（gantt.ts の labelOf） */
export const nameOf = (label: string): string => label.replace(/ \d+ 回目$/, '');

/**
 * 読める時刻が 1 つも無ければ null。
 * waitingSec は、いま人の確認を待っている秒。返事を受け付けている確認（reply_wait）は時系列に待ちの帯が無いので、ここで最後の行に足す。
 * running は、いま動いている段の表示名と秒。時系列の動いている帯は 1 本だけなので、並列の枠で同時に動いているほかの段をここで足す。
 */
export function buildTimeBars(gantt: GanttModel, waitingSec: number | null = null, running: readonly { label: string; sec: number }[] = []): TimeBars | null {
  if (!gantt.hasTimes) return null;
  const extra = waitingSec !== null && !gantt.live ? Math.max(waitingSec, 0) : null;
  const total = gantt.totalSec + (extra ?? 0);
  const ratio = (sec: number): number => (total > 0 ? Math.min(Math.max(sec / total, 0), 1) : 0);
  const place = (b: GanttBar): Pick<TimeBar, 'seconds' | 'start' | 'end'> => ({ seconds: b.endSec - b.startSec, start: ratio(b.startSec), end: ratio(b.endSec) });
  const rows: TimeBar[] = [];
  for (const { label, run, wait } of gantt.rows) {
    if (run !== null) rows.push({ kind: 'run', label, ...place(run), failed: run.failed, live: run.live });
    if (wait !== null) rows.push({ kind: 'wait', label: WAIT_LABEL, ...place(wait), failed: false, live: wait.live });
  }
  if (gantt.live) {
    const missing = running.filter((r) => !rows.some((row) => row.live && nameOf(row.label) === r.label));
    const bars = missing.map(({ label, sec }): TimeBar => ({ kind: 'run', label, ...place({ startSec: Math.max(total - sec, 0), endSec: total }), failed: false, live: true }));
    const from = rows.findIndex((r) => r.live);
    const live = from < 0 ? [] : rows.splice(from);
    rows.push(...[...live, ...bars].sort((a, b) => a.start - b.start));
  }
  if (rows.length === 0) return null;
  if (extra !== null) rows.push({ kind: 'wait', label: WAIT_LABEL, ...place({ startSec: gantt.totalSec, endSec: total }), failed: false, live: true });
  const shown = rows.slice(-MAX_TIME_ROWS);
  return { rows: shown, omitted: gantt.omittedRows + rows.length - shown.length };
}
