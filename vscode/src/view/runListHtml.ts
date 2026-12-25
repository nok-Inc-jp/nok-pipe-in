// 実行の一覧（実行の画面の左の欄）→ HTML の文字列（純粋）。D0019・D0111。
// 上から、絞り込みの入力・状態ごとの見出し・行・省いた件数の文字。行は 2 行（セッション名と時間／いまの段・結果）。状態のタブは入口（entryHtml.ts）にある。
// 色は var(--vscode-*)、CSS はクラスだけ。外から来た文字（セッション名・パイプ名・段の名前・結果・ブランチ名・セッション ID・key）はすべて escapeHtml を通す。
// 時間は、確認待ち＝待っている時間・動いている＝経過（どちらも D0017 の数え上げ data-elapsed）・終わった＝日付。
// 行に出ないパイプ名とブランチは title に入れる。セッション ID は見出しの下の「くわしい情報」にある。
// 終わった行には読み上げの印（data-done・data-alert）を付ける。
// 動いている行で段のログが目安の時間動かないときは、2 行目の右に「⚠ 更新なし」と時間を出し、枠を点線にする（D0021。staleMark.ts）。
// 印は最初は隠れていて、パネルのスクリプトが行に is-stale を付けると見える。状態の言葉・見出し・並びは替えない。
// 絞り込みの出し分けはパネルのスクリプトがする（拡張へは送らない）。ここは全部の行を出し、出し分けの印（data-*）だけ持たせる。
import { retryTraceText } from '../domain/retryTrace.ts';
import { omittedText, stateWord } from '../domain/runList.ts';
import type { RunListView, RunRow, RunState } from '../domain/runList.ts';
import { formatDuration } from './duration.ts';
import { escapeHtml } from './escape.ts';
import { STALE_COLOR, STALE_WORD, rowStaleAttrs, staleTime } from './staleMark.ts';

export const RUN_LIST_STYLE = `
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.run-list { display: flex; flex-direction: column; gap: 10px; min-height: 0; height: 100%; }
.run-search-label { margin: 8px 0 -6px; font-size: 12px; color: var(--vscode-descriptionForeground); }
.run-search { display: flex; align-items: center; height: 36px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--vscode-descriptionForeground); border-radius: 6px; background: var(--vscode-input-background); color: var(--vscode-descriptionForeground); flex: none; }
.run-search:focus-within { border-color: var(--vscode-focusBorder); }
.run-search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--vscode-input-foreground, var(--vscode-foreground)); font: inherit; }
.run-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 14px; }
.run-group { display: flex; flex-direction: column; gap: 2px; }
.run-group-head { margin: 0; padding: 0 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; color: var(--vscode-descriptionForeground); }
.run-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.run-row { display: flex; flex-direction: column; gap: 2px; width: 100%; min-height: 44px; box-sizing: border-box; padding: 6px 8px; font: inherit; text-align: left; color: var(--vscode-foreground); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.run-row:hover { background: var(--vscode-list-hoverBackground); }
.run-row[aria-pressed="true"] { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground, var(--vscode-foreground)); outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.run-row:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.run-top { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.run-session { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.run-row[aria-pressed="true"] .run-session { font-weight: 600; }
.run-time { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--vscode-descriptionForeground); }
.run-time .elapsed { color: inherit; }
.run-row.is-waiting .run-time { color: var(--ink-wait); font-weight: 600; }
.run-row[aria-pressed="true"] .run-time, .run-row[aria-pressed="true"] .run-sub { color: inherit; }
.run-sub { min-width: 0; font-size: 12px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
.run-foot { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; min-width: 0; }
.run-stale { display: none; margin-left: auto; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--vscode-foreground); }
.run-row.is-stale { border-style: dashed; border-color: ${STALE_COLOR}; }
.run-row.is-stale .run-stale { display: inline; }
.run-row.is-stale[aria-pressed="true"] { outline-style: dashed; }
.run-empty, .run-none { margin: 0; padding: 0 8px; color: var(--vscode-descriptionForeground); }
.run-omitted { margin: 0; padding: 0 8px; color: var(--vscode-descriptionForeground); font-size: 12px; }
`;

const GROUPS: readonly [string, string][] = [
  ['waiting', 'あなたの確認待ち'],
  ['running', '動いている'],
  ['done', '終わった'],
];

/** 見出し・タブの区分。待ち（idle）は「動いている」に入れる。 */
function groupOf(state: RunState): string {
  return state === 'idle' ? 'running' : state;
}

function rowClass(row: RunRow): string {
  const classes = ['run-row', `is-${row.state}`];
  if (row.state === 'done' && row.result !== null && row.result !== '合格') classes.push('is-failed');
  if (row.other) classes.push('is-other');
  return classes.join(' ');
}

/** 1 行目の右：確認待ちは待っている時間、動いている行は経過（どちらも数え上げる）、ほかは最後に動いた日付。 */
function renderTime(row: RunRow): string {
  const sec = row.state === 'waiting' ? row.waitingSec : row.state === 'running' && row.elapsed !== null ? row.elapsed.seconds : null;
  const body = sec === null ? escapeHtml(row.updatedDate) : `<span class="elapsed" data-elapsed="${Math.floor(sec)}">${formatDuration(sec)}</span>`;
  return `<span class="run-time">${body}</span>`;
}

// 失敗の跡の文（D0102）が結果まで言う言葉。この結果の行では、結果の言葉を重ねて出さない
const TOLD_BY_TRACE: readonly (string | null)[] = ['合格', '不合格'];

/** 2 行目：いまの段（終わった行は結果）・失敗の跡・別の worktree・前の実行。 */
function renderSub(row: RunRow): string {
  const trace = retryTraceText(row);
  const parts = row.state === 'done' ? [] : [row.stage];
  if (row.state === 'idle' || (row.state === 'done' && !(trace !== null && TOLD_BY_TRACE.includes(row.result)))) parts.push(stateWord(row));
  if (trace !== null) parts.push(trace);
  if (row.other) parts.push('別の worktree');
  if (row.previous) parts.push('前の実行');
  return `<span class="run-sub">${parts.map(escapeHtml).join('・')}</span>`;
}

/** 印が出る行だけ run-foot で包み、2 行目の右に「⚠ 更新なし」を置く。 */
function renderFoot(row: RunRow, stale: string): string {
  if (stale === '') return renderSub(row);
  return `<span class="run-foot">${renderSub(row)}<span class="run-stale">${STALE_WORD} ${staleTime(row.quietSec)}</span></span>`;
}

// 結果がこの言葉の終わった行は、失敗で終わった行として、パネルのスクリプトが読み上げの知らせに使う（data-alert。D0102）
const ALERT_RESULTS: readonly string[] = ['不合格', '段が失敗', '実行できず'];

function renderRow(row: RunRow, selected: string, staleAfterSec: number | null): string {
  // 読み上げのための印：終わった行は data-done、失敗で終わった行はさらに data-alert（結果の言葉）
  const done = row.state === 'done' ? ' data-done="1"' : '';
  const alert = row.state === 'done' && row.result !== null && ALERT_RESULTS.includes(row.result) ? ` data-alert="${escapeHtml(row.result)}"` : '';
  const marks =
    `data-group="${groupOf(row.state)}" data-sid="${escapeHtml(row.sessionId ?? '')}" data-branch="${escapeHtml(row.branch ?? '')}" data-name="${escapeHtml(row.session)}"${done}${alert}`;
  const where = [row.pipe, ...(row.branch === null ? [] : [row.branch])].join('・');
  // 動いている行だけが印の対象（確認待ち・待ち・終わった・前の実行には出さない）
  const stale = rowStaleAttrs(row, staleAfterSec);
  return (
    `<li ${marks}><button type="button" class="${rowClass(row)}" data-run="${escapeHtml(row.key)}" title="${escapeHtml(where)}" aria-pressed="${row.key === selected ? 'true' : 'false'}"${stale}>` +
    `<span class="run-top"><span class="run-session">${escapeHtml(row.session)}</span>${renderTime(row)}</span>${renderFoot(row, stale)}` +
    '</button></li>'
  );
}

function renderGroup(key: string, title: string, rows: readonly RunRow[], selected: string, staleAfterSec: number | null): string {
  const mine = rows.filter((r) => groupOf(r.state) === key);
  if (mine.length === 0) return '';
  const items = mine.map((r) => renderRow(r, selected, staleAfterSec)).join('');
  return `<section class="run-group" data-group="${key}"><h2 class="run-group-head">${title}</h2><ul class="run-rows">${items}</ul></section>`;
}

function renderOmitted(list: RunListView): string {
  const notes: string[] = [];
  for (const { place, count } of list.omitted) {
    const text = omittedText(count);
    if (text === '') continue;
    const where = place === null ? '' : `<span>${escapeHtml(place)}：</span>`;
    notes.push(`<p class="run-omitted">${where}${text}</p>`);
  }
  if (list.omittedWorktrees > 0) notes.push(`<p class="run-omitted">別の worktree を ${Math.floor(list.omittedWorktrees)} 個、省いています</p>`);
  return notes.join('');
}

/**
 * 実行の一覧。行を並べ替えない（渡された順のまま）。選んでいる行だけ aria-pressed="true"。行が 0 でも出す。
 * staleAfterSec は「止まっているかも」の目安の秒（D0021）。null なら更新なしの印は出さない。
 */
export function renderRunList(list: RunListView, staleAfterSec: number | null = null): string {
  const search =
    '<label class="run-search-label" for="run-filter">実行をさがす</label>' +
    '<div class="run-search"><input type="search" id="run-filter" data-keep="filter" placeholder="名前・ID・ブランチ" autocomplete="off"></div>';
  const groups = GROUPS.map(([key, title]) => renderGroup(key, title, list.rows, list.selected, staleAfterSec)).join('');
  const empty = list.rows.length === 0 ? '<p class="run-none">実行がありません</p>' : '<p class="run-empty" hidden>該当する実行がありません</p>';
  return (
    `<div class="run-list">${search}` +
    `<div class="run-scroll" data-scroll="list">${groups}${empty}${renderOmitted(list)}</div></div>`
  );
}
