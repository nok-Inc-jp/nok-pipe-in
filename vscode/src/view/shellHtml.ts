// パネルの枠組み（Web アプリの形）→ HTML の文字列（純粋）。D0019・D0111。
// 2 つの画面を持つ：入口（entryHtml.ts。実行がいくつもあるときの一覧）と、実行の画面（左の一覧・右の詳細）。どちらを見せるかはパネルのスクリプトが持ち、HTML は始めの画面（start）だけを決める。
// 詳細は上から、見出し・メタ・知らせ・道のり（trackHtml.ts）・タブ。最初に見せるタブは「いま」（nowHtml.ts）。段が分からない記録では道のりを出さず「図と出力」を先に見せる。
// 色は var(--vscode-*)、CSS はクラスだけ（style= は使わない）。外から来た文字はすべて escapeHtml を通す。
// 選んでいる run の行（一覧の rows のうち selected）があればそこから、無ければ図の状態（view）から詳細の上の部分を作る。
// 選んだ行が動いていて段のログが目安の時間動かないとき（D0021）は、見出しに「⚠ 止まっているかも」のバッジ、メタの下に知らせを足す（どちらも行の quietSec から作る）。
// 幅の @media（1100px・800px）はこのファイルの 2 つだけ。「いま」「成果物」・入口の狭い幅の規則もここに書く。
// 実際にスクロールする外側の枠（<main class="detail">・入口・「成果物」と「エージェント・スキル」のタブパネル）は data-scroll を持ち、パネルのスクリプトが描き直しのあとも位置を覚える。
import { WAITING_MESSAGE, pickableLogStages, reasonNodeIds, terminalFor } from '../domain/pipelineView.ts';
import type { Elapsed, PipelineView, TerminalView } from '../domain/pipelineView.ts';
import type { StartScreen } from '../domain/entry.ts';
import { healedNodes } from '../domain/retryTrace.ts';
import { DEFAULT_RUN_DISPLAY } from '../domain/runDisplay.ts';
import type { RunDisplay } from '../domain/runDisplay.ts';
import { UNAVAILABLE_COST_TEXT, stateWord } from '../domain/runList.ts';
import type { RunListView, RunRow } from '../domain/runList.ts';
import type { OutputItem } from '../domain/stageLog.ts';
import { renderArtifacts } from './artifactsHtml.ts';
import { formatDuration } from './duration.ts';
import { ENTRY_STYLE, renderEntry } from './entryHtml.ts';
import { escapeHtml } from './escape.ts';
import { renderFlowSvg } from './flowSvg.ts';
import { PAR_COLOR } from './frameStyle.ts';
import { renderGantt } from './ganttHtml.ts';
import { NOW_STYLE, renderNow } from './nowHtml.ts';
import { REPLY_STYLE } from './replyHtml.ts';
import { renderReasons } from './reasonsHtml.ts';
import { renderRunList } from './runListHtml.ts';
import {
  STALE_BADGE_WORD,
  STALE_COLOR,
  STALE_NOTICE_HEAD,
  STALE_NOTICE_SUB,
  STALE_NOTICE_TAIL,
  rowStaleAttrs,
  staleTime,
} from './staleMark.ts';
import { stateIcon } from './stateIcons.ts';
import type { StateIcon } from './stateIcons.ts';
import { renderTimes } from './timesHtml.ts';
import { renderTools } from './toolsHtml.ts';
import { TRACK_STYLE, renderTrack } from './trackHtml.ts';
import { renderStageCosts, renderUsage, renderUsageUnavailable } from './usageHtml.ts';

export const SHELL_STYLE = `
.app { --ink-wait: color-mix(in srgb, var(--vscode-charts-yellow, var(--vscode-foreground)) 45%, var(--vscode-foreground)); --ink-run: color-mix(in srgb, var(--vscode-charts-blue) 55%, var(--vscode-foreground)); --ink-bad: color-mix(in srgb, var(--vscode-charts-red, var(--vscode-errorForeground)) 75%, var(--vscode-foreground)); --soft-wait: color-mix(in srgb, var(--vscode-charts-yellow, var(--vscode-foreground)) 18%, var(--vscode-editor-background)); --soft-run: color-mix(in srgb, var(--vscode-charts-blue) 18%, var(--vscode-editor-background)); --soft-bad: color-mix(in srgb, var(--vscode-charts-red, var(--vscode-errorForeground)) 14%, var(--vscode-editor-background)); --track-par: ${PAR_COLOR}; display: flex; flex-direction: column; height: 100vh; min-width: 0; }
.topbar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; min-height: 40px; padding: 4px 16px; box-sizing: border-box; border-bottom: 1px solid var(--vscode-panel-border); background: var(--vscode-editorWidget-background); }
.topbar-name { font-weight: 700; letter-spacing: 0.02em; }
.topbar-dim { font-size: 12px; color: var(--vscode-descriptionForeground); }
.topbar-spacer { flex: 1; }
.topbar-wt { padding: 1px 10px; border: 1px solid var(--vscode-charts-blue); border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--vscode-charts-blue); }
.app code { font-family: var(--vscode-editor-font-family, monospace); font-size: 11.5px; }
.app-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: clamp(240px, 24vw, 320px) minmax(0, 1fr); }
.sidebar { min-width: 0; min-height: 0; display: flex; flex-direction: column; box-sizing: border-box; padding: 12px; overflow: hidden; border-right: 1px solid var(--vscode-panel-border); background: var(--vscode-editorWidget-background); }
.detail { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; padding: 16px 20px; overflow: hidden; }
.back { flex: none; align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; min-height: 28px; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--vscode-textLink-foreground); font: inherit; cursor: pointer; }
.back::before { content: ''; width: 7px; height: 7px; margin-left: 3px; border: 0 solid currentColor; border-width: 0 0 1.6px 1.6px; transform: rotate(45deg); }
.back:hover { text-decoration: underline; }
.back:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
.detail > .back { display: none; }
.head { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.head-title { margin: 0; min-width: 0; font-size: 20px; font-weight: 600; overflow-wrap: anywhere; }
.head-title:focus { outline: none; }
.badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border: 1px solid transparent; border-radius: 6px; background: color-mix(in srgb, var(--vscode-foreground) 10%, var(--vscode-editor-background)); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--vscode-foreground); }
.badge-icon { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.badge.is-waiting { background: var(--soft-wait); color: var(--ink-wait); }
.badge.is-running, .badge.is-done { background: var(--soft-run); color: var(--ink-run); }
.badge.is-failed { background: var(--soft-bad); color: var(--ink-bad); }
.badge .elapsed { color: inherit; }
.secondary { min-height: 28px; padding: 4px 12px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); font: inherit; font-size: 12px; cursor: pointer; }
.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
.secondary:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
.detail-meta { flex: none; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin-top: -6px; font-size: 13px; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }
.detail-meta .elapsed { color: inherit; }
.meta-line { min-width: 0; overflow-wrap: anywhere; }
.meta-more { min-height: 24px; padding: 0 2px; border: 0; background: transparent; color: var(--vscode-textLink-foreground); font: inherit; cursor: pointer; }
.meta-more:hover { text-decoration: underline; }
.meta-more:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 1px; }
.meta-info { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 4px 20px; }
.meta-info code { padding: 1px 6px; border-radius: 4px; background: var(--vscode-textCodeBlock-background); color: var(--vscode-foreground); overflow-wrap: anywhere; }
.notice { flex: none; display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; border: 1px solid var(--vscode-charts-yellow, var(--vscode-foreground)); border-radius: 6px; background: var(--vscode-inputValidation-warningBackground, transparent); color: var(--vscode-foreground); }
.notice-sub { font-size: 12px; color: var(--vscode-foreground); }
${REPLY_STYLE}${TRACK_STYLE}${NOW_STYLE}${ENTRY_STYLE}.badge.stale-badge { display: none; color: var(--vscode-foreground); }
.badge.stale-badge.is-stale { display: inline-flex; border-style: dashed; border-color: ${STALE_COLOR}; }
.notice.stale-notice { display: none; border-style: dashed; border-color: ${STALE_COLOR}; background: transparent; }
.notice.stale-notice.is-stale { display: flex; }
.detail-tabs { flex: none; display: flex; flex-wrap: wrap; gap: 0 20px; margin-top: 4px; border-bottom: 1px solid var(--vscode-panel-border); }
.detail-tabs button { min-height: 28px; padding: 8px 0; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--vscode-descriptionForeground); font: inherit; white-space: nowrap; cursor: pointer; }
.detail-tabs button[aria-selected="true"] { border-bottom-color: var(--vscode-charts-blue); color: var(--ink-run); font-weight: 600; }
.detail-tabs button:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.tabpanel { flex: 1 1 auto; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: auto; }
[hidden] { display: none !important; }
.split { flex: 1 1 auto; min-height: 0; min-width: 0; display: grid; grid-template-columns: clamp(260px, 26vw, 340px) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 16px; }
.pane-diagram { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow: auto; border: 1px solid var(--vscode-panel-border); border-radius: 6px; padding: 8px; box-sizing: border-box; }
.zoom-bar { position: sticky; top: 0; z-index: 1; flex: none; align-self: flex-end; display: flex; gap: 2px; background: var(--vscode-editor-background); }
.zoom-bar button { min-width: 28px; min-height: 24px; padding: 2px 6px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: transparent; color: var(--vscode-foreground); font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; }
.zoom-bar button:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.diagram-bars { position: sticky; top: 0; z-index: 1; flex: none; align-self: flex-end; display: flex; align-items: center; gap: 8px; background: var(--vscode-editor-background); }
.display-bar { display: flex; gap: 2px; }
.display-bar button { min-height: 24px; padding: 2px 8px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: transparent; color: var(--vscode-foreground); font: inherit; font-size: 12px; cursor: pointer; }
.display-bar button[aria-pressed="true"] { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border-color: var(--vscode-focusBorder); }
.display-bar button:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.pane-right { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.pane-output { flex: 0 0 34%; min-height: 0; display: flex; flex-direction: column; }
.pane-gantt { flex: 1 1 auto; min-height: 0; overflow: auto; border: 1px solid var(--vscode-panel-border); border-radius: 6px; padding: 8px; box-sizing: border-box; }
@media (max-width: 1100px) {
  .detail { overflow: auto; }
  .tabpanel { flex: none; overflow: visible; }
  .split { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
  .pane-diagram { max-height: 60vh; }
  .pane-right { display: flex; flex-direction: column; }
  .pane-output { flex: none; height: 40vh; }
  .pane-gantt { flex: none; max-height: 50vh; }
  .now { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
  .now-main, .now-side, .now-work, .now-doc { overflow: visible; min-height: 0; }
  .now-actions { position: sticky; bottom: 0; z-index: 1; }
  .art { grid-template-rows: auto; }
  .art-list { max-height: 60vh; }
  .art-body { max-height: 70vh; }
}
@media (max-width: 800px) {
  .app { height: auto; }
  .app-body { grid-template-columns: minmax(0, 1fr); }
  .sidebar { display: none; }
  .detail > .back { display: inline-flex; }
  .entry { overflow: visible; }
  .entry-row, .entry-row.is-waiting { grid-template-columns: minmax(0, 1fr) auto; }
  .entry-how { grid-column: 1; }
  .entry-row > .entry-read, .entry-row > .entry-go { grid-column: 2; grid-row: 1 / span 2; }
  .detail { overflow: visible; }
  .art { grid-template-columns: minmax(0, 1fr); }
  .art-list { max-height: 30vh; }
  .art-body { max-height: 60vh; }
}
`;

const DASH = '—';

/** 一覧の行が無いときの、空の一覧（作業フォルダは図の状態の記録なしの表示から）。 */
export function emptyListFor(view: PipelineView): RunListView {
  return { rows: [], selected: 'here|', omitted: [], omittedWorktrees: 0, workDir: view.noRecords?.workDir ?? '' };
}

function stageLabel(view: PipelineView, stage: string): string {
  return view.stageLabels[stage] ?? stage;
}

// ---- 上のバー ----

function renderTopbar(list: RunListView, row: RunRow | null, display: RunDisplay): string {
  const dir = list.workDir === '' ? '' : `<span class="topbar-dim"><span class="sr-only">作業フォルダ </span><code>${escapeHtml(list.workDir)}</code></span>`;
  const wt =
    row !== null && row.other
      ? `<span class="topbar-wt">別の worktree を表示中${row.branch === null ? '' : `：${escapeHtml(row.branch)}`}</span>`
      : '';
  return `<header class="topbar"><span class="topbar-name">pipe-in</span>${dir}<span class="topbar-spacer"></span>${wt}${renderDisplayBar(display)}</header>`;
}

// ---- 詳細の上の部分 ----

/** 状態の印。色だけでなく形でも見分けられるようにする。待ち（段の合間）には印が無い */
function badgeIcon(row: RunRow): StateIcon | null {
  if (row.state === 'waiting') return 'hand';
  if (row.state === 'running') return 'spin';
  if (row.state === 'idle') return null;
  return row.result !== null && row.result !== '合格' ? 'cross' : 'check';
}

function renderBadge(row: RunRow): string {
  const cls = row.state === 'done' ? (row.result !== null && row.result !== '合格' ? 'is-failed' : 'is-done') : `is-${row.state}`;
  const wait =
    row.state === 'waiting' && row.waitingSec !== null
      ? ` <span class="elapsed" data-elapsed="${Math.floor(row.waitingSec)}">${formatDuration(row.waitingSec)}</span>`
      : '';
  const icon = badgeIcon(row);
  return `<span class="badge ${cls}">${icon === null ? '' : stateIcon(icon, 'badge-icon')}${escapeHtml(stateWord(row))}${wait}</span>`;
}

/** 「⚠ 止まっているかも」のバッジ。is-stale が付くまで CSS で隠す。 */
function renderStaleBadge(stale: string): string {
  return stale === '' ? '' : `<span class="badge stale-badge"${stale}>${STALE_BADGE_WORD}</span>`;
}

/** 全体の経過の要素。数え上げる（live）ときだけ基準の秒（data-elapsed）を持たせる。無ければ「—」（要素を出さない）。 */
function renderElapsed(elapsed: Elapsed | null): string {
  if (elapsed === null) return DASH;
  const attr = elapsed.live ? ` data-elapsed="${Math.floor(elapsed.seconds)}"` : '';
  return `<span class="elapsed"${attr}>${formatDuration(elapsed.seconds)}</span>`;
}

/** 1 行のメタ（パイプ・ブランチ・経過・費用）と、押すと開く「くわしい情報」（セッション ID・最後に動いた時刻）。 */
function renderMeta(view: PipelineView, row: RunRow | null): string {
  const cost = row !== null ? row.costText : view.usageUnavailable !== null ? UNAVAILABLE_COST_TEXT : `$${view.totalCostUsd.toFixed(3)}`;
  const parts = [
    ...(row === null ? [] : [escapeHtml(row.pipe), ...(row.branch === null ? [] : [escapeHtml(row.branch)])]),
    `経過 ${renderElapsed(row === null ? view.elapsed : row.elapsed)}`,
    `費用 ${escapeHtml(cost)}`,
  ];
  const line = `<span class="meta-line">${parts.join('・')}</span>`;
  if (row === null) return `<div class="detail-meta">${line}</div>`;
  const sid = row.sessionId === null ? DASH : `<code>${escapeHtml(row.sessionId)}</code>`;
  return (
    `<div class="detail-meta">${line}` +
    '<button type="button" class="meta-more" data-more data-keep="more" aria-expanded="false">くわしい情報</button>' +
    `<div class="meta-info" data-more-body hidden><span>セッション ID ${sid}</span><span>最後に動いた ${escapeHtml(row.updatedText)}</span></div></div>`
  );
}

/** 道のりを作れない記録だけに出す文：最終の結果・いま動いている段・次を待っている・記録なし。道のりがあるときは、タブ「いま」が同じことを言う。 */
function renderStatusLine(view: PipelineView): string {
  if (view.noRecords) {
    return `<p class="banner-msg">${escapeHtml(view.noRecords.message)}：${escapeHtml(view.noRecords.workDir)}</p>`;
  }
  if (view.final !== null) {
    const cls = view.final === 'PASSED' ? 'is-done' : 'is-failed';
    return `<p class="banner-msg ${cls}">最終の結果：${escapeHtml(view.final)}</p>`;
  }
  if (view.runningStage !== null && view.terminal.source !== null) {
    const src = view.terminal.source;
    const attempt = src.attempt === null ? '' : `（${src.attempt} 回目）`;
    return `<p class="banner-msg is-running">${escapeHtml(`いま：${stageLabel(view, src.stage)}${attempt}`)}</p>`;
  }
  if (view.pendingReview === null && view.reply == null && view.waiting) return `<p class="banner-msg">${escapeHtml(WAITING_MESSAGE)}</p>`;
  return '';
}

/**
 * 「この段のログが（時間）更新されていません。」の知らせ。プロセスは調べていないことと、長い段では動いていても更新されないことを添える。
 * 確認の答え方の案内（nowHtml.ts）とは別の要素。is-stale が付くまで CSS で隠す。
 */
function renderStaleNotice(row: RunRow | null, stale: string): string {
  if (row === null || stale === '') return '';
  return (
    `<div class="notice stale-notice" role="status"${stale}>` +
    `<strong>${STALE_NOTICE_HEAD} ${staleTime(row.quietSec)} ${STALE_NOTICE_TAIL}</strong>` +
    `<span class="notice-sub">${STALE_NOTICE_SUB}</span>` +
    '</div>'
  );
}

/** 入口へ戻るボタン。左の一覧の上と、一覧をたたむ狭い幅のための詳細の上の 2 か所に置き、CSS でどちらか 1 つだけ見せる。 */
const back = (keep: string): string => `<button type="button" class="back" data-open-entry data-keep="${keep}">実行の一覧</button>`;

function renderHead(row: RunRow | null, stale: string): string {
  const title = row === null ? '実行の記録' : row.session;
  const badge = row === null ? '' : renderBadge(row) + renderStaleBadge(stale);
  return `<div class="head"><h1 class="head-title" tabindex="-1" data-screen-title="run">${escapeHtml(title)}</h1>${badge}</div>`;
}

// ---- 詳細のタブとパネル ----

// 詳細のタブ。「いま」（D0111）が先頭で、ほかは今までの中身のまま。「エージェント・スキル」は D0050。
type DetailTab = 'now' | 'diagram' | 'artifacts' | 'tools' | 'usage';
const DETAIL_TABS: readonly [DetailTab, string][] = [
  ['now', 'いま'],
  ['diagram', '図と出力'],
  ['artifacts', '成果物'],
  ['tools', 'エージェント・スキル'],
  ['usage', '使用量'],
];

function renderTabs(first: DetailTab): string {
  const buttons = DETAIL_TABS.map(
    ([key, label]) =>
      `<button type="button" role="tab" aria-selected="${key === first ? 'true' : 'false'}" data-detail-tab="${key}" data-keep="detail-tab:${key}">${label}</button>`,
  );
  return `<div class="detail-tabs" role="tablist" aria-label="表示の切り替え" data-detail-default="${first}">${buttons.join('')}</div>`;
}

/** タブパネル。scroll は、このパネル自身が実際にスクロールするとき、その位置を覚える印（data-scroll の値）。 */
function panel(key: DetailTab, first: DetailTab, body: string, scroll?: string): string {
  const hide = key === first ? '' : ' hidden';
  const mark = scroll === undefined ? '' : ` data-scroll="${scroll}"`;
  return `<div class="tabpanel" role="tabpanel" data-detail-panel="${key}"${hide}${mark}>${body}</div>`;
}

function renderWarnings(warnings: string[]): string {
  if (warnings.length === 0) return '';
  const items = warnings.map((w) => `<li>${escapeHtml(w)}</li>`);
  return `<section><h2 class="terminal-title">注意</h2><ul class="warnings">${items.join('')}</ul></section>`;
}

function renderItem(item: OutputItem): string {
  if (item.kind === 'tool') {
    const target = item.target === null ? '' : ` ${item.target}`;
    return `<div class="line line-tool">${escapeHtml(`· ${item.tool}${target}`)}</div>`;
  }
  return `<div class="line">${escapeHtml(item.text)}</div>`;
}

function renderTerminal(view: PipelineView, terminal: TerminalView): string {
  const source = terminal.source;
  const title =
    source === null
      ? '出力（ログなし）'
      : `出力：${stageLabel(view, source.stage)}${source.attempt === null ? '' : `（${source.attempt} 回目）`}`;
  return (
    `<section class="pane-output"><h2 class="terminal-title">${escapeHtml(title)}</h2>` +
    `<div class="terminal" data-scroll="output">${terminal.items.map(renderItem).join('')}</div></section>`
  );
}

/**
 * 枠の中の段ごとの、隠した出力の欄（D0063）。枠の中の段の節を押すと、パネルのスクリプトがその段の欄だけを見せる。
 * 見出しは「出力：<段の表示名>（N 回目）」、ログが無ければ「（ログなし）」。スクロール位置は欄ごとに覚える（data-scroll-name）。
 */
function renderStageTerminals(view: PipelineView): string {
  return pickableLogStages(view)
    .map((stage) => {
      const { terminal } = terminalFor(view, stage);
      const source = terminal.source;
      const suffix = source === null ? '（ログなし）' : source.attempt === null ? '' : `（${source.attempt} 回目）`;
      const title = `出力：${stageLabel(view, stage)}${suffix}`;
      return (
        `<section class="pane-output" data-log-for="${escapeHtml(stage)}" hidden><h2 class="terminal-title">${escapeHtml(title)}</h2>` +
        `<div class="terminal" data-scroll="output" data-scroll-name="${escapeHtml(stage)}">${terminal.items.map(renderItem).join('')}</div></section>`
      );
    })
    .join('');
}

// 図の拡大縮小のボタン（D0019-AC-79）。倍率の文字と aria-label は panelScript.ts が倍率に合わせて書き換える。
const ZOOM_BAR =
  '<div class="zoom-bar" role="group" aria-label="図の大きさ">' +
  '<button type="button" data-zoom="out" data-keep="zoom:out" aria-label="図を小さく">−</button>' +
  '<button type="button" data-zoom="reset" data-keep="zoom:reset" aria-label="図の大きさを 100% に戻す（今 100%）">100%</button>' +
  '<button type="button" data-zoom="in" data-keep="zoom:in" aria-label="図を大きく">＋</button>' +
  '</div>';

// 表示のボタン（D0102）。道のりの玉も止められるよう、上のバーに置く（D0111）。「動きを止める」は動きの設定が none でないときだけ。「表示の設定」はいつも出す。
// 押したときの動き（止める・戻す・動きを減らすで隠す）と設定画面を開く知らせは panelScript.ts。
function renderDisplayBar(display: RunDisplay): string {
  const stop =
    display.motion === 'none'
      ? ''
      : '<button type="button" data-motion-stop data-keep="motion-stop" aria-pressed="false">動きを止める</button>';
  return (
    '<div class="display-bar" role="group" aria-label="表示">' +
    stop +
    '<button type="button" data-display-settings data-keep="display-settings">表示の設定</button>' +
    '</div>'
  );
}

function renderDiagramPanel(view: PipelineView, staleAfterSec: number | null, display: RunDisplay): string {
  // 失敗の跡（heal）のときだけ、やり直しで合格した判定の節を図に渡す
  const opts = { motion: display.motion, retry: display.retry, healed: display.retry === 'heal' ? healedNodes(view) : new Map<string, number>() };
  return (
    '<div class="split">' +
    `<div class="pane-diagram" data-scroll="diagram"><div class="diagram-bars">${ZOOM_BAR}</div>${renderFlowSvg(view.nodes, new Set(reasonNodeIds(view)), staleAfterSec, view.frames, opts)}` +
    `${renderWarnings(view.warnings)}${renderReasons(view)}${renderTimes(view)}</div>` +
    `<div class="pane-right">${renderTerminal(view, view.terminal)}${renderStageTerminals(view)}` +
    `<section class="pane-gantt" data-scroll="gantt">${renderGantt(view.gantt, staleAfterSec)}</section></div>` +
    '</div>'
  );
}

/**
 * パネルの本体：上のバー・入口・実行の画面（左の一覧・右の詳細）。一覧は行が 0・1 つでも出す。
 * staleAfterSec は「止まっているかも」の目安の秒（D0021）。null なら更新なしの印は出さない。
 * start は始めに見せる画面（開いたときだけ効く。描き直しでは、パネルのスクリプトが今の画面を保つ）。
 */
export function renderShell(
  view: PipelineView,
  list: RunListView,
  staleAfterSec: number | null = null,
  display: RunDisplay = DEFAULT_RUN_DISPLAY,
  start: StartScreen = 'run',
): string {
  const row = list.rows.find((r) => r.key === list.selected) ?? null;
  // 選んだ行が動いていて、最後の更新からの秒と目安がそろうときの印の属性。バッジと知らせは、この有る無しでどちらも出すか、どちらも出さないかが決まる
  const stale = rowStaleAttrs(row, staleAfterSec);
  const track = renderTrack(view, display, staleAfterSec);
  const first: DetailTab = track === '' ? 'diagram' : 'now';
  const hide = (screen: StartScreen): string => (screen === start ? '' : ' hidden');
  return (
    `<div class="app" data-start="${start}">` +
    renderTopbar(list, row, display) +
    `<section class="entry" data-screen="entry" data-scroll="entry" aria-label="実行の入口"${hide('entry')}>${renderEntry(list, staleAfterSec)}</section>` +
    `<div class="app-body" data-screen="run"${hide('run')}>` +
    `<nav class="sidebar" aria-label="実行の一覧">${back('open-entry')}${renderRunList(list, staleAfterSec)}</nav>` +
    '<main class="detail" data-scroll="detail">' +
    back('open-entry-narrow') +
    renderHead(row, stale) +
    renderMeta(view, row) +
    (track === '' ? renderStatusLine(view) : '') +
    renderStaleNotice(row, stale) +
    track +
    renderTabs(first) +
    panel('now', first, renderNow(view)) +
    panel('diagram', first, renderDiagramPanel(view, staleAfterSec, display)) +
    panel('artifacts', first, renderArtifacts(view), 'panel-artifacts') +
    panel('tools', first, renderTools(view.tools ?? null), 'panel-tools') +
    panel(
      'usage',
      first,
      view.usageUnavailable !== null ? renderUsageUnavailable(view.usageUnavailable) : renderStageCosts(view.stageCosts) + renderUsage(view.usage),
    ) +
    '</main></div></div>'
  );
}
