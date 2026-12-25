// 道のり（D0111）→ HTML の文字列（純粋）。段を駅に見立てて、実行の画面の上に並べる。形（並び・状態）は domain/runTrack.ts が決める。
// 1 マス＝1 つの駅か並列の枠。マスは CSS の格子で、入りきらない分は次の行へ折り返す（横のスクロールを出さない）。
// 線は駅から次の駅まで（マスの右端まで）。玉・満ちる線は、動いている駅へ向かう線（1 つ前のマスの線）に載せる。
// 差し戻しの矢印は、マスごとの断片（is-tail・is-mid・is-head）を上の帯に並べて 1 本に見せる。折り返しても行の端まで続くので、置き場所の計算が要らない。
// 色は var(--vscode-*)、style= は使わない。外から来た文字（段の表示名・枠の名前）は escapeHtml を通す。
import type { PipelineView } from '../domain/pipelineView.ts';
import { fillRatio } from '../domain/runDisplay.ts';
import type { RunDisplay, RunMotion } from '../domain/runDisplay.ts';
import { buildTrack } from '../domain/runTrack.ts';
import type { ReviewMark, StopState, Track, TrackItem, TrackStop } from '../domain/runTrack.ts';
import { formatDuration } from './duration.ts';
import { escapeHtml } from './escape.ts';
import { formatUsd } from './money.ts';
import { stateIcon } from './stateIcons.ts';
import type { StateIcon } from './stateIcons.ts';
import { STALE_WORD, staleAttrs, staleTime } from './staleMark.ts';

// 幅の切り替えは道のり自身の幅で決める（@container）。左の一覧の有る無しで、同じ窓の幅でも道のりの幅が変わるため。
export const TRACK_STYLE = `
.track-box { flex: none; min-width: 0; container-type: inline-size; }
.track, .tk-in { list-style: none; margin: 0; padding: 0; display: grid; }
.track { grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); row-gap: 14px; }
.tk-item { position: relative; min-width: 0; display: flex; flex-direction: column; box-sizing: border-box; }
.track.has-loops > .tk-item { padding-top: 18px; }
.track.has-frames > .tk-item:not(.tk-frame) { padding-top: 22px; }
.track.has-frames.has-loops > .tk-item:not(.tk-frame) { padding-top: 40px; }
.tk-rail { position: relative; display: flex; align-items: center; height: 28px; }
.tk-mark { position: relative; z-index: 1; flex: none; display: grid; place-items: center; width: 28px; height: 28px; box-sizing: border-box; border: 2px solid var(--vscode-descriptionForeground); border-radius: 50%; background: var(--vscode-editor-background); color: var(--vscode-descriptionForeground); }
.tk-icon { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.is-done > .tk-rail > .tk-mark { border-color: var(--vscode-button-background); background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
.is-running > .tk-rail > .tk-mark { border-color: var(--vscode-charts-blue); color: var(--vscode-charts-blue); }
.is-waiting > .tk-rail > .tk-mark { border-color: var(--vscode-charts-yellow, var(--vscode-foreground)); color: var(--ink-wait); }
.is-failed > .tk-rail > .tk-mark { border-color: var(--ink-bad); color: var(--ink-bad); }
.is-skipped > .tk-rail > .tk-mark { border-style: dashed; }
.tk-line { flex: 1 1 auto; min-width: 0; height: 12px; overflow: visible; }
.tk-line .rail { stroke: var(--vscode-descriptionForeground); stroke-opacity: 0.45; stroke-width: 2; }
.tk-line .rail.is-on { stroke: var(--vscode-charts-blue); stroke-opacity: 1; }
.tk-chip { position: absolute; left: calc(50% + 14px); top: 50%; transform: translate(-50%, -50%); z-index: 1; padding: 1px 8px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-foreground) 10%, var(--vscode-editor-background)); color: var(--vscode-foreground); font-size: 12px; line-height: 18px; white-space: nowrap; }
.tk-chip.is-waiting { background: var(--soft-wait); color: var(--ink-wait); font-weight: 600; }
.tk-chip.is-approved { background: var(--soft-run); color: var(--ink-run); }
.tk-name { margin-top: 6px; padding-right: 10px; font-size: 14px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.tk-meta { padding-right: 10px; font-size: 12px; line-height: 1.6; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }
.tk-meta .elapsed { color: inherit; }
.tk-meta .is-bad { color: var(--ink-bad); }
.is-pending > .tk-name, .is-skipped > .tk-name { color: var(--vscode-descriptionForeground); }
.tk-stale { display: none; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.tk-item.is-stale > .tk-stale { display: block; }
.tk-item.is-stale > .tk-rail > .tk-mark { border-style: dashed; border-color: var(--vscode-charts-orange, var(--vscode-foreground)); }
.tk-back { position: absolute; top: 2px; height: 14px; box-sizing: border-box; border: 0 dashed var(--ink-bad); }
.tk-back.is-mid { left: 0; right: 0; border-top-width: 1.5px; }
.tk-back.is-tail { left: 0; width: 15px; border-top-width: 1.5px; border-right-width: 1.5px; border-top-right-radius: 10px; }
.tk-back.is-head { left: 13px; right: 0; border-top-width: 1.5px; border-left-width: 1.5px; border-top-left-radius: 10px; }
.tk-back.is-self { left: 4px; width: 20px; border-width: 1.5px 1.5px 0; border-radius: 10px 10px 0 0; }
.tk-back.is-head::after, .tk-back.is-self::after { content: ''; position: absolute; left: -5px; bottom: -3px; border: 4px solid transparent; border-top: 6px solid var(--ink-bad); border-bottom-width: 0; }
.track.has-frames > .tk-item:not(.tk-frame) > .tk-back.is-tail, .track.has-frames > .tk-item:not(.tk-frame) > .tk-back.is-head, .track.has-frames > .tk-item:not(.tk-frame) > .tk-back.is-self { height: 36px; }
.tk-frame { grid-column: span 2; }
.tk-box { position: relative; margin-right: 24px; padding: 20px 12px 10px 14px; border: 2px solid var(--vscode-descriptionForeground); border-radius: 12px; }
.tk-frame.is-running > .tk-box, .tk-frame.is-done > .tk-box { border-color: var(--track-par); }
.tk-frame.is-failed > .tk-box { border-color: var(--ink-bad); }
.tk-box-tab { position: absolute; left: 12px; top: -11px; max-width: calc(100% - 24px); box-sizing: border-box; padding: 1px 10px; border-radius: 999px; background: var(--vscode-foreground); color: var(--vscode-editor-background); font-size: 12px; font-weight: 600; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tk-in { grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 10px 8px; }
.tk-out { position: absolute; right: 0; top: 30px; width: 24px; height: 12px; overflow: visible; }
.track.has-loops > .tk-frame > .tk-out { top: 48px; }
.tk-out .rail { stroke: var(--vscode-descriptionForeground); stroke-opacity: 0.45; stroke-width: 2; }
.tk-out .rail.is-on { stroke: var(--vscode-charts-blue); stroke-opacity: 1; }
@container (max-width: 640px) {
  .track { grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); }
  .track > .tk-item > .tk-meta:not(.is-live), .tk-chip { display: none; }
  .tk-name { padding-right: 4px; font-size: 12px; }
}
`;

const STATE_WORDS: Readonly<Record<StopState, string>> = {
  pending: 'まだ',
  running: '動いている',
  waiting: '確認待ち',
  done: '済み',
  failed: '失敗',
  skipped: '通らなかった',
};
const ICONS: Readonly<Partial<Record<StopState, StateIcon>>> = { running: 'spin', waiting: 'hand', done: 'check', failed: 'cross' };
const REVIEW_WORDS: Readonly<Record<ReviewMark, string>> = { todo: '確認', waiting: '確認待ち', approved: '確認済み' };

const num = (n: number): string => String(Number(n.toFixed(2)));
const stopsOf = (item: TrackItem): readonly TrackStop[] => (item.kind === 'stop' ? [item.stop] : item.stops);
const nameOf = (item: TrackItem): string => (item.kind === 'stop' ? item.stop.stage : item.name);

/** 駅の名前の下の字。「まだ」「通らなかった」「2 回目・1:23」「1:09・$0.300」など。 */
function metaParts(s: TrackStop, display: RunDisplay): string[] {
  if (s.state === 'skipped') return [STATE_WORDS.skipped];
  if (s.state === 'pending') return [s.fails > 0 ? `<span class="is-bad">${s.fails} 回目は不合格</span>` : STATE_WORDS.pending];
  const parts: string[] = [];
  if (s.round >= 2) parts.push(`${s.round} 回目`);
  if (s.state === 'running') {
    if (s.runningSec !== null) parts.push(`<span class="elapsed" data-elapsed="${Math.floor(s.runningSec)}">${formatDuration(s.runningSec)}</span>`);
    return parts.length > 0 ? parts : [STATE_WORDS.running];
  }
  if (s.durationSec !== null) parts.push(formatDuration(s.durationSec));
  if (s.costUsd !== null) parts.push(formatUsd(s.costUsd));
  if (s.state === 'failed') parts.push(`<span class="is-bad">${s.fails > 0 ? '不合格' : STATE_WORDS.failed}</span>`);
  if (s.healed && display.retry === 'heal') parts.push(`<span class="is-bad">${s.fails} 回不合格、直して合格</span>`);
  return parts;
}

/** 駅の丸。形で状態を見分ける。まだ・通らなかった段は、印の無い丸。 */
function mark(state: StopState): string {
  const icon = ICONS[state];
  return `<span class="tk-mark">${icon === undefined ? '' : stateIcon(icon, 'tk-icon')}</span>`;
}

/** 駅の名前と、その下の字・更新なしの印。 */
function caption(s: TrackStop, display: RunDisplay, staleAfterSec: number | null): string {
  const word = STATE_WORDS[s.state] + (s.review === null || s.state === 'waiting' ? '' : `・${REVIEW_WORDS[s.review]}`);
  const live = s.state === 'running' ? ' is-live' : '';
  const stale = staleAttrs(s.quietSec, staleAfterSec) !== '' ? `<span class="tk-stale">${STALE_WORD} ${staleTime(s.quietSec)}</span>` : '';
  return (
    `<span class="tk-name">${escapeHtml(s.label)}<span class="sr-only">（${word}）</span></span>` +
    `<span class="tk-meta${live}">${metaParts(s, display).join('・')}</span>${stale}`
  );
}

interface LineSpec {
  /** 線のどこまで通ったか（0・50・100） */
  on: 0 | 50 | 100;
  motion: string;
}

/** 動いている駅（枠）へ向かう線に載せる玉か、満ちる線。始まりの時刻が読めない古い記録では、図と同じく動きを付けない（D0017）。 */
function motionLine(motion: RunMotion, to: TrackItem, staleAfterSec: number | null): string {
  const running = stopsOf(to).find((s) => s.state === 'running' && s.runningSec !== null);
  if (running === undefined || motion === 'none') return '';
  const at = 'x1="0" y1="6" x2="100%" y2="6"';
  if (motion === 'fill') {
    const sec = Math.max(0, Math.floor(running.runningSec ?? 0));
    return `<line class="fill is-run" pathLength="100" stroke-dasharray="${num(fillRatio(sec) * 100)} 100" data-fill="${sec}" ${at}/>`;
  }
  return `<line class="train" data-train="${escapeHtml(nameOf(to))}" pathLength="100"${staleAttrs(running.quietSec, staleAfterSec)} ${at}/>`;
}

/** item から次へ出る線。玉は、動いている項目のうち先頭へ向かう線だけに載せる（続けて動くのは 1 つ）。 */
function lineSpec(items: readonly TrackItem[], i: number, display: RunDisplay, staleAfterSec: number | null): LineSpec {
  const next = items[i + 1]!;
  const reached = stopsOf(next).some((s) => s.state !== 'pending' && s.state !== 'skipped');
  const target = items.findIndex((it, k) => k >= 1 && stopsOf(it).some((s) => s.state === 'running'));
  const motion = target === i + 1 ? motionLine(display.motion, next, staleAfterSec) : '';
  // 満ちる線を載せる線は、通った色で塗らない（満ちていくのが見えるように）
  if (motion !== '' && display.motion === 'fill') return { on: 0, motion };
  const waiting = stopsOf(items[i]!).some((s) => s.state === 'waiting');
  return { on: reached ? 100 : waiting ? 50 : 0, motion };
}

function renderLine(cls: string, spec: LineSpec): string {
  const on = spec.on === 0 ? '' : `<line class="rail is-on" x1="0" y1="6" x2="${spec.on}%" y2="6"/>`;
  return `<svg class="${cls}" aria-hidden="true"><line class="rail" x1="0" y1="6" x2="100%" y2="6"/>${on}${spec.motion}</svg>`;
}

/** 項目の上を通る、差し戻しの矢印の断片。1 つの項目を通るものは重ねない（同じ高さで重なるため、種類ごとに 1 つ）。 */
function backPieces(track: Track, i: number): string {
  const kinds = new Set<string>();
  const at = (stage: string): number => track.items.findIndex((it) => stopsOf(it).some((s) => s.stage === stage));
  for (const loop of track.loops) {
    const from = at(loop.from);
    const to = at(loop.to);
    if (from < 0 || to < 0) continue;
    if (from === to) {
      if (i === from) kinds.add('is-self');
    } else if (i === from) kinds.add('is-tail');
    else if (i === to) kinds.add('is-head');
    else if (i > Math.min(from, to) && i < Math.max(from, to)) kinds.add('is-mid');
  }
  return [...kinds].map((k) => `<span class="tk-back ${k}" aria-hidden="true"></span>`).join('');
}

/** 矢印の中身の言葉（読み上げと、色や線が見えにくいときのため）。 */
function loopWords(track: Track): string {
  const labels = new Map(track.items.flatMap(stopsOf).map((s) => [s.stage, s.label]));
  const name = (stage: string): string => labels.get(stage) ?? stage;
  return track.loops
    .map((l) => (l.from === l.to ? `${name(l.from)}を ${l.count} 回やり直した` : `${name(l.from)}から${name(l.to)}へ ${l.count} 回戻した`))
    .join('、');
}

function chip(s: TrackStop): string {
  return s.review === null ? '' : `<span class="tk-chip is-${s.review}">${REVIEW_WORDS[s.review]}</span>`;
}

function stopLi(s: TrackStop, display: RunDisplay, staleAfterSec: number | null, extra: { back: string; line: string }): string {
  const stale = s.state === 'running' ? staleAttrs(s.quietSec, staleAfterSec) : '';
  return (
    `<li class="tk-item is-${s.state}" data-stop="${escapeHtml(s.stage)}"${stale}>${extra.back}` +
    `<span class="tk-rail">${mark(s.state)}${extra.line}${chip(s)}</span>${caption(s, display, staleAfterSec)}</li>`
  );
}

/** 道のり。段が分からない記録では空の文字（タブ「図と出力」を先に見せる）。 */
export function renderTrack(view: PipelineView, display: RunDisplay, staleAfterSec: number | null = null): string {
  const track = buildTrack(view);
  if (track === null) return '';
  const arrows = display.retry === 'arrow' && track.loops.length > 0;
  const items = track.items.map((item, i) => {
    const back = arrows ? backPieces(track, i) : '';
    const spec = i + 1 < track.items.length ? lineSpec(track.items, i, display, staleAfterSec) : null;
    if (item.kind === 'stop') return stopLi(item.stop, display, staleAfterSec, { back, line: spec === null ? '' : renderLine('tk-line', spec) });
    const inner = item.stops.map((s) => stopLi(s, display, staleAfterSec, { back: '', line: '' })).join('');
    return (
      `<li class="tk-item tk-frame is-${item.status}" data-frame="${escapeHtml(item.name)}">${back}` +
      `<div class="tk-box"><span class="tk-box-tab">同時に・${escapeHtml(item.name)}</span><ol class="tk-in">${inner}</ol></div>` +
      `${spec === null ? '' : renderLine('tk-out', spec)}</li>`
    );
  });
  const cls = ['track', ...(arrows ? ['has-loops'] : []), ...(track.items.some((i) => i.kind === 'frame') ? ['has-frames'] : [])];
  const words = arrows ? `<p class="sr-only">${escapeHtml(loopWords(track))}</p>` : '';
  return `<div class="track-box"><ol class="${cls.join(' ')}" aria-label="段の道のり">${items.join('')}</ol>${words}</div>`;
}
