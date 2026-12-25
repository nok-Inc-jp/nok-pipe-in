// タブ「いま」（D0111）→ HTML の文字列（純粋）。実行の状態で中身が変わる：確認する文書と返事・していること・結果。右に「かかった時間」。
// 何を見せるかは domain/nowView.ts と domain/timeBars.ts が決める。文書の中身は「成果物」のタブと同じ変換（renderContent）を使う。
// 返事のボタンは文書の枠の外に置き、文書が長くてもいつも見えるようにする（狭い幅では画面の下に張り付ける。shellHtml.ts の @media）。
// 外から来た文字（段の表示名・文書・ログの行・理由・コマンドに入る名前）はすべて escapeHtml を通す。色は var(--vscode-*)、style= は使わない。
import type { ArtifactEntry } from '../domain/artifacts.ts';
import { buildNow } from '../domain/nowView.ts';
import type { NowReason, NowStage, NowView } from '../domain/nowView.ts';
import { WAITING_MESSAGE } from '../domain/pipelineView.ts';
import type { PipelineView } from '../domain/pipelineView.ts';
import { buildTimeBars, nameOf } from '../domain/timeBars.ts';
import type { TimeBar } from '../domain/timeBars.ts';
import { CUT_NOTICE, OMIT_NOTICE, displayName, renderContent } from './artifactsHtml.ts';
import { formatDuration } from './duration.ts';
import { escapeHtml } from './escape.ts';
import { renderReplyActions } from './replyHtml.ts';

/** 1101px 以上の形。狭い幅の規則は shellHtml.ts の既存の 2 つの @media の中に書く。 */
export const NOW_STYLE = `
.now { flex: 1 1 auto; min-height: 0; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) clamp(260px, 30%, 366px); grid-template-rows: minmax(0, 1fr); gap: 24px 48px; padding-top: 12px; }
.now-main { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.now-head { flex: none; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
.now-title { margin: 0; min-width: 0; font-size: 18px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.now-title .elapsed { font-size: 14px; font-weight: 400; }
.now-file { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; min-width: 0; font-size: 13px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
.now-open { flex: none; min-height: 24px; padding: 2px 0; border: 0; background: transparent; color: var(--vscode-textLink-foreground); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.now-open:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
.now-doc { flex: 1 1 auto; min-height: 96px; min-width: 0; overflow: auto; }
.now-doc:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
.now-doc .md { max-width: 76ch; padding: 0 12px 12px 0; }
.now-doc .md > :first-child { margin-top: 0; }
.now-doc .art-plain { padding: 0 12px 12px 0; }
.now-empty { margin: 0; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
.now-actions { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 12px 0 4px; border-top: 1px solid var(--vscode-panel-border); background: var(--vscode-editor-background); }
.now-actions .secondary { min-height: 32px; padding: 6px 16px; font-size: inherit; }
.now-reason { flex: none; margin: 0; padding: 12px 16px; border-radius: 8px; background: var(--soft-bad); color: var(--vscode-foreground); line-height: 1.6; overflow-wrap: anywhere; }
.now-reason p { margin: 0; }
.now-reason strong { color: var(--ink-bad); }
.now-work { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 16px; }
.now-stage { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
.now-lines { list-style: none; margin: 0; padding: 0; }
.now-lines li { display: grid; grid-template-columns: 5em minmax(0, 1fr); gap: 0 12px; padding: 9px 0; border-bottom: 1px solid var(--vscode-panel-border); }
.now-lines li:last-child .now-text { font-weight: 600; }
.now-verb { color: var(--vscode-descriptionForeground); }
.now-text { min-width: 0; overflow-wrap: anywhere; }
.now-side { min-width: 0; min-height: 0; overflow: auto; }
.now-side h2 { margin: 0 0 12px; font-size: 15px; font-weight: 600; }
.bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.bar { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; font-size: 13px; }
.bar-name { min-width: 0; overflow-wrap: anywhere; }
.bar-time { color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }
.bar-time .elapsed { color: inherit; }
.bar.is-wait.is-live .bar-time { color: var(--ink-wait); }
.bar.is-failed .bar-time { color: var(--ink-bad); }
.bar-svg { flex: 1 0 100%; display: block; width: 100%; height: 8px; }
.bar-rail { fill: color-mix(in srgb, var(--vscode-foreground) 10%, transparent); }
.bar-fill { fill: var(--vscode-charts-blue); }
.bar.is-wait .bar-fill { fill: var(--vscode-charts-yellow, var(--vscode-foreground)); }
.bar.is-failed .bar-fill { fill: var(--vscode-charts-red, var(--vscode-errorForeground)); }
.bars-more { margin: 10px 0 0; font-size: 12px; color: var(--vscode-descriptionForeground); }
`;

/** 「いま」に出す文書の HTML の長さの上限（文字数）。「成果物」のタブにも同じ文書が入るので、こちらは小さめに抑える。 */
export const NOW_DOC_MAX_CHARS = 2 * 1024 * 1024;

const shown = (text: string): string => escapeHtml(displayName(text));

function head(title: string, doc: ArtifactEntry | null): string {
  const open =
    doc === null ? '' : `<span class="now-file"><span>${shown(doc.name)}</span><button type="button" class="now-open" data-artifact="${escapeHtml(doc.name)}" data-keep="now-open">エディタで開く</button></span>`;
  return `<header class="now-head"><h2 class="now-title">${shown(title)}</h2>${open}</header>`;
}

/** 文書の中身。スクロールの位置は文書の名前ごとに覚える（描き直しても、読んでいた所が残る）。 */
function docBody(doc: ArtifactEntry): string {
  const content = renderContent(doc);
  const body = content.length > NOW_DOC_MAX_CHARS ? `<p class="art-omit">${OMIT_NOTICE}</p>` : content;
  const cut = doc.cut ? `<p class="art-cut">${CUT_NOTICE}</p>` : '';
  const name = escapeHtml(doc.name);
  return `${cut}<div class="now-doc" data-scroll="now" data-scroll-name="${name}" tabindex="0" role="region" aria-label="${shown(doc.label)}（${shown(doc.name)}）" data-keep="now-doc">${body}</div>`;
}

const empty = (text: string): string => `<p class="now-empty">${escapeHtml(text)}</p>`;

function readyDoc(view: PipelineView, name: string | null): ArtifactEntry | null {
  return name === null ? null : (view.artifacts.find((a) => a.name === name && a.ready) ?? null);
}

function reasonBox(reason: NowReason | null): string {
  if (reason === null) return '';
  const [first = '', ...rest] = reason.lines;
  return `<div class="now-reason"><p><strong>${escapeHtml(reason.title)}：</strong>${shown(first)}</p>${rest.map((l) => `<p>${shown(l)}</p>`).join('')}</div>`;
}

/**
 * パネルのボタンで返せない確認の、答え方の案内。どこで返すかは記録の持ち主（driver）で変わる（D0077・D0079）：
 * driver なし＝端末の pipe-in --review／pipe-dev＝会話か record review・/pipe-in --artifact／pipe-chat＝会話か pipe-in-gen chat review。
 */
export function renderAnswerGuide(view: PipelineView): string {
  if (view.pendingReview === null) return '';
  const { stage, doc } = view.pendingReview;
  const code = (text: string): string => `<code>${escapeHtml(text)}</code>`;
  let how: string;
  if (view.chatPipe !== null) {
    how =
      `答え方：${code('/pipe-in:pipe-run')} を流している会話で返す。コマンドなら ${code(`pipe-in-gen chat review --pipe ${view.chatPipe} approved`)}` +
      `（直してほしいときは ${code('revise --feedback "…"')}、やめるときは ${code('quit')}）`;
  } else if (view.hasDriver !== true) {
    // 端末の記録（--pause で止めた SDK の実行）。パイプの記録なら --pipe <名前> を付ける
    const pipe = view.pausePipe == null ? '' : ` --pipe ${view.pausePipe}`;
    how =
      `答え方：端末で ${code(`pipe-in --review approve${pipe}`)}` +
      `（直してほしいときは ${code(`pipe-in --review revise --feedback "…"${pipe}`)}、やめるときは ${code(`pipe-in --review quit${pipe}`)}）`;
  } else {
    how =
      `答え方：会話で返す。コマンドなら ${code(`python -m pipe_in record review ${stage} approved`)}` +
      `（直してほしいときは ${code('revise --feedback "…"')}、やめるときは ${code('quit')}）。` +
      `${code('/pipe-in --artifact')} のときは、アーティファクトのボタンでも答えられます`;
  }
  return (
    '<div class="notice" role="status"><strong>読んで、承認か修正の依頼を返してください</strong>' +
    `<span class="notice-sub">${how}</span>${doc === '' ? '' : `<span class="notice-sub">文書：${code(displayName(doc))}</span>`}</div>`
  );
}

function reviewBody(view: PipelineView, now: Extract<NowView, { kind: 'review' }>): string {
  const doc = readyDoc(view, now.doc);
  const where = view.pendingReview?.doc ?? view.reply?.doc ?? '';
  const body = doc === null ? empty(`文書がまだ読めません。書き終わると、ここに出ます。${where === '' ? '' : `文書：${displayName(where)}`}`) : docBody(doc);
  const answer = view.reply != null ? renderReplyActions(view, now.approve) : `<div class="now-actions">${renderAnswerGuide(view)}</div>`;
  return head(`${now.label}の文書を確かめてください`, doc) + body + answer;
}

function workLines(s: NowStage): string {
  if (s.lines.length === 0) return empty('まだ動きの記録がありません');
  return `<ul class="now-lines">${s.lines.map((l) => `<li><span class="now-verb">${escapeHtml(l.verb)}</span><span class="now-text">${shown(l.text)}</span></li>`).join('')}</ul>`;
}

function runningBody(now: Extract<NowView, { kind: 'running' }>): string {
  const [only] = now.stages;
  const single = now.stages.length === 1 && only !== undefined;
  const title = single ? `${only.label}${only.round >= 2 ? `の ${only.round} 回目` : ''}を進めています` : `${now.stages.map((s) => s.label).join('・')}を同時に進めています`;
  const work = single ? workLines(only) : now.stages.map((s) => `<section><h3 class="now-stage">${shown(s.label)}${s.round >= 2 ? ` ${s.round} 回目` : ''}</h3>${workLines(s)}</section>`).join('');
  return `${head(title, null)}${reasonBox(now.reason)}<div class="now-work" data-scroll="now" data-scroll-name="work">${work}</div>`;
}

/** 終わった・次を待っているときの、最後の文書。 */
function lastDoc(view: PipelineView, title: string, name: string | null, reason: NowReason | null): string {
  const doc = readyDoc(view, name);
  return head(title, doc) + reasonBox(reason) + (doc === null ? empty('まだ成果物がありません') : `${empty(`最後の文書：${displayName(doc.label)}`)}${docBody(doc)}`);
}

function mainBody(view: PipelineView): string {
  if (view.noRecords !== null) return head(view.noRecords.message, null) + empty(`作業フォルダ：${view.noRecords.workDir}`);
  const now = buildNow(view);
  switch (now.kind) {
    case 'review':
      return reviewBody(view, now);
    case 'running':
      return runningBody(now);
    case 'done':
      return lastDoc(view, `結果：${now.word}`, now.doc, now.reason);
    case 'idle':
      return lastDoc(view, view.waiting ? WAITING_MESSAGE : '始まるのを待っています', now.doc, null);
  }
}

/** 棒が見えなくならない、いちばん短い幅（%） */
const MIN_BAR = 1.5;
const pct = (n: number): string => String(Number((n * 100).toFixed(2)));

/**
 * live は、いま動いている・待っている時間（見出しの札や道のりと同じ秒）。棒の長さは時系列のまま、文字だけこの秒を出す。
 * null（始まりが読めない古い記録）なら、数え上げずに、時系列と同じ止まった時間を出す（D0017）。
 */
function renderBar(b: TimeBar, live: number | null): string {
  const cls = ['bar', `is-${b.kind}`, ...(b.live ? ['is-live'] : []), ...(b.failed ? ['is-failed'] : [])];
  const sec = Math.floor(live ?? b.seconds);
  const time = live !== null ? `<span class="elapsed" data-elapsed="${sec}">${formatDuration(sec)}</span>` : formatDuration(sec);
  const after = b.kind === 'wait' && b.live ? ' 待っています' : b.failed ? ' 不合格' : '';
  const width = Math.max(b.end - b.start, MIN_BAR / 100);
  const x = Math.min(b.start, 1 - width);
  return (
    `<li class="${cls.join(' ')}"><span class="bar-name">${shown(b.label)}</span><span class="bar-time">${time}${after}</span>` +
    `<svg class="bar-svg" aria-hidden="true"><rect class="bar-rail" x="0" width="100%" height="8" rx="4"/><rect class="bar-fill" x="${pct(x)}%" width="${pct(width)}%" height="8" rx="4"/></svg></li>`
  );
}

function sideBody(view: PipelineView): string {
  const waiting = view.nodes.find((n) => n.waitingSec != null)?.waitingSec ?? null;
  const running = view.nodes.flatMap((n) => (n.runningSec == null ? [] : [{ label: n.label, sec: n.runningSec }]));
  const bars = buildTimeBars(view.gantt, waiting, running);
  if (bars === null) return '';
  const liveSec = (b: TimeBar): number | null => (!b.live ? null : b.kind === 'wait' ? waiting : (running.find((r) => r.label === nameOf(b.label))?.sec ?? null));
  const more = bars.omitted > 0 ? `<p class="bars-more">古い ${bars.omitted} 件は「図と出力」の時系列にあります</p>` : '';
  return `<aside class="now-side" data-scroll="now-side" aria-label="かかった時間"><h2>かかった時間</h2><ul class="bars">${bars.rows.map((b) => renderBar(b, liveSec(b))).join('')}</ul>${more}</aside>`;
}

export function renderNow(view: PipelineView): string {
  return `<div class="now"><section class="now-main">${mainBody(view)}</section>${sideBody(view)}</div>`;
}
