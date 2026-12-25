// 入口（D0111）→ HTML の文字列（純粋）。実行がいくつもあるときに、待っているものから片づけるための一覧。
// 見出しと行のことばは domain/entry.ts、並びは渡された一覧（sortRows）のまま。
// 承認・修正の依頼・中止は、ここには置かない（文書が見えている画面でだけ返す）。確認待ちの行に出すのは「文書を読む」だけ。
// 行を押したことは data-open-run（実行の目印）でパネルのスクリプトに伝える。拡張は、直前に出した一覧にある目印だけを受け付ける。
// 外から来た文字（名前・パイプ・ブランチ・段・結果・目印）は escapeHtml を通す。色は var(--vscode-*)、style= は使わない。
import { entryLine, entryTitle } from '../domain/entry.ts';
import { retryTraceText } from '../domain/retryTrace.ts';
import { countStates } from '../domain/runList.ts';
import type { RunListView, RunRow, RunState } from '../domain/runList.ts';
import { formatDuration } from './duration.ts';
import { escapeHtml } from './escape.ts';
import { STALE_WORD, rowStaleAttrs, staleTime } from './staleMark.ts';

export const ENTRY_STYLE = `
.entry { flex: 1 1 auto; min-height: 0; min-width: 0; overflow: auto; }
.entry-in { max-width: 1056px; margin: 0 auto; padding: 28px 20px 48px; box-sizing: border-box; }
.entry-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; }
.entry-title { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.3; }
.entry-title:focus { outline: none; }
.entry-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.entry-tabs button { display: inline-flex; align-items: center; gap: 5px; min-height: 32px; padding: 4px 14px; border: 1px solid var(--vscode-descriptionForeground); border-radius: 999px; background: transparent; color: var(--vscode-foreground); font: inherit; font-size: 13px; cursor: pointer; }
.entry-tabs button[aria-selected="true"] { border-color: var(--vscode-charts-blue); background: var(--soft-run); color: var(--ink-run); font-weight: 600; }
.entry-tabs button:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
.entry-tabs .count { font-variant-numeric: tabular-nums; }
.entry-group { margin-top: 28px; }
.entry-group-head { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--vscode-descriptionForeground); }
.entry-rows { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--vscode-panel-border); }
.entry-rows > li { border-bottom: 1px solid var(--vscode-panel-border); }
.entry-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 332px) 112px; align-items: center; gap: 6px 20px; width: 100%; box-sizing: border-box; padding: 12px 16px; border: 0; background: transparent; color: var(--vscode-foreground); font: inherit; text-align: left; cursor: pointer; }
.entry-row:hover { background: var(--vscode-list-hoverBackground); }
.entry-row:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.entry-what, .entry-how { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.entry-name { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.entry-sub { font-size: 13px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
.entry-state { font-size: 13px; font-variant-numeric: tabular-nums; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
.entry-state .elapsed { color: inherit; }
.entry-row.is-waiting .entry-state { color: var(--ink-wait); font-weight: 600; }
.entry-row.is-running .entry-state { color: var(--ink-run); font-weight: 600; }
.entry-row.is-failed .entry-state { color: var(--ink-bad); }
.entry-row .run-stale { margin-left: 8px; }
.entry-row.is-stale .run-stale { display: inline; }
.segs { display: flex; gap: 4px; }
.seg { flex: 1 1 0; min-width: 0; height: 8px; box-sizing: border-box; border: 1px solid var(--vscode-descriptionForeground); border-radius: 999px; }
.seg.is-done { border-color: var(--vscode-charts-blue); background: var(--vscode-charts-blue); }
.seg.is-running { border-color: var(--vscode-charts-blue); background: var(--soft-run); }
.seg.is-waiting { border-color: var(--vscode-charts-yellow, var(--vscode-foreground)); background: var(--vscode-charts-yellow, var(--vscode-foreground)); }
.seg.is-failed { border-color: var(--vscode-charts-red, var(--vscode-errorForeground)); background: var(--vscode-charts-red, var(--vscode-errorForeground)); }
.seg.is-skipped { border-style: dashed; }
.entry-read { min-height: 36px; padding: 6px 16px; border: 1px solid var(--vscode-descriptionForeground); border-radius: 6px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); font: inherit; white-space: nowrap; cursor: pointer; }
.entry-read:hover { background: var(--vscode-button-secondaryHoverBackground); }
.entry-read:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
.entry-go { justify-self: end; width: 9px; height: 9px; box-sizing: border-box; margin-right: 6px; border: 0 solid var(--vscode-foreground); border-width: 1.6px 1.6px 0 0; transform: rotate(45deg); }
.entry-none { margin: 28px 0 0; color: var(--vscode-descriptionForeground); }
`;

const TABS: readonly [keyof ReturnType<typeof countStates>, string][] = [
  ['all', 'すべて'],
  ['waiting', '確認待ち'],
  ['running', '動いている'],
  ['done', '終わった'],
];
const GROUPS: readonly [string, string][] = [
  ['waiting', '確認待ち'],
  ['running', '動いている'],
  ['done', '終わった'],
];
/** 見出し・タブの区分。待ち（idle）は「動いている」に入れる（左の一覧と同じ）。 */
const groupOf = (state: RunState): string => (state === 'idle' ? 'running' : state);

/** 確認待ちは待ち時間、動いている行は経過。数え上げる。 */
function liveTime(row: RunRow): string {
  const sec = row.state === 'waiting' ? row.waitingSec : row.state === 'running' && row.elapsed !== null ? row.elapsed.seconds : null;
  return sec === null ? '' : ` <span class="elapsed" data-elapsed="${Math.floor(sec)}">${formatDuration(sec)}</span>`;
}

function renderSteps(row: RunRow): string {
  const steps = row.steps ?? [];
  if (steps.length === 0) return '';
  const done = steps.filter((s) => s === 'done').length;
  return `<span class="segs" role="img" aria-label="${steps.length} つの段のうち ${done} つが済み">${steps.map((s) => `<span class="seg is-${s}"></span>`).join('')}</span>`;
}

function renderRow(row: RunRow, staleAfterSec: number | null): string {
  const key = escapeHtml(row.key);
  const failed = row.state === 'done' && row.result !== null && row.result !== '合格';
  const cls = `entry-row is-${row.state}${failed ? ' is-failed' : ''}`;
  const sub = [row.pipe, row.branch, row.other ? '別の worktree' : null, row.previous ? '前の実行' : null, retryTraceText(row)].filter((x) => x !== null);
  const stale = rowStaleAttrs(row, staleAfterSec);
  const mark = stale === '' ? '' : `<span class="run-stale">${STALE_WORD} ${staleTime(row.quietSec)}</span>`;
  const body =
    `<span class="entry-what"><span class="entry-name">${escapeHtml(row.session)}</span><span class="entry-sub">${sub.map(escapeHtml).join('・')}</span></span>` +
    `<span class="entry-how"><span class="entry-state">${escapeHtml(entryLine(row))}${liveTime(row)}${mark}</span>${renderSteps(row)}</span>`;
  // 確認待ちの行は、中に「文書を読む」のボタンを置くので、行はボタンにしない（ボタンの中にボタンは置けない）。行のどこを押しても同じに開く
  const inner =
    row.state === 'waiting'
      ? `<div class="${cls}" data-open-run="${key}">${body}<button type="button" class="entry-read" data-open-run="${key}" data-keep="entry:${key}" aria-label="${escapeHtml(row.session)}の文書を読む">文書を読む</button></div>`
      : `<button type="button" class="${cls}" data-open-run="${key}" data-keep="entry:${key}"${stale}>${body}<span class="entry-go" aria-hidden="true"></span></button>`;
  return `<li data-entry="${groupOf(row.state)}">${inner}</li>`;
}

export function renderEntry(list: RunListView, staleAfterSec: number | null = null): string {
  const counts = countStates(list.rows);
  const tabs = TABS.map(
    ([key, label]) =>
      `<button type="button" role="tab" aria-selected="${key === 'all' ? 'true' : 'false'}" data-list-tab="${key}" data-keep="list-tab:${key}">${label}<span class="count">${counts[key]}</span></button>`,
  ).join('');
  const groups = GROUPS.map(([key, title]) => {
    const mine = list.rows.filter((r) => groupOf(r.state) === key);
    if (mine.length === 0) return '';
    return `<section class="entry-group" data-entry-group="${key}"><h2 class="entry-group-head">${title}</h2><ul class="entry-rows">${mine.map((r) => renderRow(r, staleAfterSec)).join('')}</ul></section>`;
  }).join('');
  const none = list.rows.length === 0 ? '<p class="entry-none">実行がありません</p>' : '<p class="entry-none" data-entry-empty hidden>該当する実行がありません</p>';
  return (
    '<div class="entry-in"><header class="entry-head">' +
    `<h1 class="entry-title" tabindex="-1" data-screen-title="entry">${entryTitle(list.rows)}</h1>` +
    `<div class="entry-tabs" role="tablist" aria-label="状態で絞り込む">${tabs}</div></header>${groups}${none}</div>`
  );
}
