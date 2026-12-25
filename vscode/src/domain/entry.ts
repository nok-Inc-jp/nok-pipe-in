// 入口（D0111）：実行がいくつもあるときに、待っているものから片づけるための一覧。始めに出す画面・見出し・行のことばを決める。純粋。
// 並びは左の一覧（sortRows）と同じ。状態と段の名前は一覧の行（RunRow）から取り、記録を読み直さない。
import type { RunRow } from './runList.ts';

export type StartScreen = 'entry' | 'run';

/** 確認待ちと動いている実行。段の合間（待ち）は、急いで見るものが無いので数えない */
const isLive = (r: Pick<RunRow, 'state'>): boolean => r.state === 'waiting' || r.state === 'running';

/** パネルを開いたときに出す画面。急いで見る実行が 2 つ以上なら入口、1 つ以下ならその実行の画面。 */
export function startScreen(rows: readonly Pick<RunRow, 'state'>[]): StartScreen {
  return rows.filter(isLive).length >= 2 ? 'entry' : 'run';
}

export function entryTitle(rows: readonly Pick<RunRow, 'state'>[]): string {
  const waiting = rows.filter((r) => r.state === 'waiting').length;
  if (waiting > 0) return `${waiting} 件があなたの確認を待っています`;
  const running = rows.filter((r) => r.state === 'running').length;
  return running > 0 ? `${running} 件が動いています` : '動いている実行はありません';
}

const DASH = '—';

/** 行のことば（時間は別に、数え上げる印を付けて出す）。 */
export function entryLine(row: Pick<RunRow, 'state' | 'stage' | 'result' | 'updatedDate'>): string {
  if (row.state === 'waiting') return `${row.stage}の確認待ち`;
  if (row.state === 'running') {
    // 一覧の行の段は「実装（2 回目）」の形
    const again = /^(.*)（(\d+) 回目）$/.exec(row.stage);
    return again === null ? `${row.stage}が動いている` : `${again[1]}の ${again[2]} 回目が動いている`;
  }
  if (row.state === 'idle') return row.stage === DASH ? '次を待っている' : `${row.stage}のあと、次を待っている`;
  const word = row.result ?? '終わった';
  return row.updatedDate === DASH ? word : `${word}・${row.updatedDate}`;
}
