// 表示の設定（D0102）の確認用ページに使う見本の記録。中身の文字だけを持つ（previewPages.ts の buildDisplayTree が、一時フォルダに書いて本物の読み取りで読む）。
// tests/fixtures/ には見本の記録を足さない。開発フローの「1 回不合格 → 合格」と「不合格で終わった」は、画面用の見本（tests/fixtures/showcase）の写しを使う。
// ここにあるのは、パイプで判定が 2 回不合格 → 合格で終わった記録と、並列の枠の中で 3 段が同時に動いている記録。
import { groupLogs, groupStateJson } from './groupSamples.ts';
import type { GroupLog } from './groupSamples.ts';

type Json = Record<string, unknown>;

function stageRun(stage: string, seq: number, attempt: number | null): Json {
  return {
    stage,
    session_id: `display-session-${seq}`,
    is_error: false,
    subtype: 'success',
    result: '完了しました',
    cost_usd: 0.1,
    num_turns: 3,
    duration_sec: 20.0,
    denials: [],
    errors: [],
    seq,
    attempt,
    note: '',
  };
}

function checkRun(stage: string, status: 'pass' | 'fail', attempt: number): Json {
  return {
    stage,
    check: {
      attempt,
      status,
      problems: status === 'fail' ? ['矢印の向きが逆になっている'] : [],
      summary: status === 'fail' ? `${attempt} 回目は直す点があります` : '直す点はありません',
    },
  };
}

/** パイプの見本：「図を描く」の判定が 2 回不合格 → 3 回目で合格して終わる（自分をやり直す判定。上限 3）。 */
export function pipeHealStateJson(): string {
  const state = {
    started_at: '2026-10-17T10:00:00',
    updated_at: '2026-10-17T10:06:00',
    pipe: 'diagram-pipe',
    name: '図をそろえる（判定で 2 回やり直し）',
    stages: [
      { name: 'survey', label: '調べる', output: 'survey.md', review: false },
      { name: 'draw', label: '図を描く', output: 'draw.md', review: false, check: { on_fail: null, max_retries: 3 } },
    ],
    runs: [
      stageRun('survey', 1, null),
      stageRun('draw', 2, 1),
      checkRun('draw', 'fail', 1),
      stageRun('draw', 3, 2),
      checkRun('draw', 'fail', 2),
      stageRun('draw', 4, 3),
      checkRun('draw', 'pass', 3),
    ],
    final: 'PASSED',
    total_cost_usd: 0.4,
  };
  return `${JSON.stringify(state, null, 2)}\n`;
}

/** 並列の枠の見本（running）から、枠の中の 3 段（流れ図・クラス図・シーケンス図）が同時に動いている記録にしたもの。 */
export function runningThreeStateJson(): string {
  const state = JSON.parse(groupStateJson('running')) as Json;
  const runs = Array.isArray(state.runs) ? (state.runs as Json[]) : [];
  state.runs = runs.filter((r) => r.stage !== 'seq');
  state.name = '図を並べて描く（3 段が同時に動く）';
  return `${JSON.stringify(state, null, 2)}\n`;
}

/** 上の記録の段のログ：シーケンス図のログも終わりの行（ResultMessage）を外して、動いている形にする。 */
export function runningThreeLogs(): GroupLog[] {
  return groupLogs('running').map((log) =>
    log.fileName.includes('_seq')
      ? { fileName: log.fileName, text: `${log.text.split('\n').filter((line) => line !== '' && !line.includes('"ResultMessage"')).join('\n')}\n` }
      : log,
  );
}
