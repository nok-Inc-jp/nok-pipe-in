// 触れるデモ（D0106）の入口のページを作る部品。書き込みはしない（書くのは demo.ts）。
// - readDemo：見本の記録（tests/fixtures/showcase/）から、段・受け入れ基準のつながり・段で起きたことを読む。
//   つながり（要件定義 → 設計書のテストの対応表 → 先に落ちた理由 → 回ごとの判定）が 1 つでも切れていたら、ID を言って止まる。
// - renderDemoPage：外から何も読み込まない 1 枚の HTML にする。記録の文字は escapeHtml か renderMarkdown（中で escapeHtml）を必ず通す。
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { escapeHtml } from '../src/view/escape.ts';
import { renderMarkdown } from '../src/view/markdownHtml.ts';
import { DEMO_CSS } from './demoCss.ts';
import { DEMO_SCRIPT } from './demoScript.ts';

export interface Check {
  attempt: number;
  ok: boolean;
  detail: string;
}
/** 受け入れ基準 1 つぶんのつながり */
export interface Trace {
  id: string;
  text: string;
  test: string;
  red: string;
  checks: Check[];
}
export type EventKind = 'done' | 'revise' | 'approved' | 'fail' | 'pass';
export interface Step {
  key: string;
  label: string;
  file: string;
  html: string;
  /** 終わりで人の確認を取る段か */
  review: boolean;
  events: { kind: EventKind; text: string }[];
}
export interface Demo {
  request: string;
  steps: Step[];
  traces: Trace[];
}

/** 下に載せる、拡張の本物の画面（確認用のページ out/preview/ の名前。拡張子なし） */
export const SCREENS = [
  { key: 'running', label: '動いている', note: '差し戻しを受けて、2 回目の実装をしているところです。「成果物」を押すと、段が書いた文書を読めます。', light: 'run-panel-artifacts-light', dark: 'run-panel-artifacts-dark' },
  { key: 'waiting', label: '確認待ち', note: '2 つの実行が、人の返事を待っています。「文書を読む」を押すと、確かめる文書が開きます。', light: 'run-panel-entry-light', dark: 'run-panel-entry-dark' },
  { key: 'editor', label: 'パイプを組む', note: '段を足したり、つなぎ替えたりして、自分のパイプを作れます。', light: 'pipe-editor-light', dark: 'pipe-editor-dark' },
] as const;

const REPO_URL = 'https://github.com/nok-Inc-jp/nok-pipe-in';
const INPUT = '00_input.md';

/** 段の見出しに添える一言（段の名前 → 文） */
const CAPTIONS: Readonly<Record<string, string>> = {
  input: 'ひとことの依頼',
  requirements: '受け入れ基準を決める',
  design: 'テスト設計もここ',
  red: '先に落ちるのを確かめる',
  implement: 'テストを通す',
  test: '基準ごとに判定する',
};

// ---- 読む ----

interface StageRow {
  name: string;
  label: string;
  output: string;
  review: boolean;
}
interface RunRow {
  stage: string;
  result?: unknown;
  review?: string;
  feedback?: string;
  attempt?: number | null;
  verdict?: { status: string; summary: string; failures: { criterion: string; detail: string }[] };
}

/** 表の行（| AC-01 | … |）のうち、先頭のセルが id のもののセル。無ければ ID とファイルを言って止まる。 */
function rowOf(markdown: string, id: string, file: string): string[] {
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells[0] === id) return cells;
  }
  throw new Error(`${id} が ${file} の表にありません。デモのつながりが切れるので止めます`);
}

const unquote = (cell: string): string => cell.replace(/^`(.*)`$/, '$1');

function eventsOf(stage: string, runs: readonly RunRow[]): Step['events'] {
  const events: Step['events'] = [];
  for (const run of runs) {
    if (run.stage !== stage) continue;
    if (run.verdict !== undefined) events.push({ kind: run.verdict.status === 'pass' ? 'pass' : 'fail', text: `${run.attempt ?? 1} 回目：${run.verdict.summary}` });
    else if (run.review === 'revise') events.push({ kind: 'revise', text: run.feedback ?? '' });
    else if (run.review === 'approved') events.push({ kind: 'approved', text: '人が承認' });
    else if (typeof run.result === 'string') events.push({ kind: 'done', text: run.result });
  }
  // 判定のある段は、判定の行が結果の文と同じことを言うので、結果の文は出さない
  return events.some((e) => e.kind === 'pass' || e.kind === 'fail') ? events.filter((e) => e.kind !== 'done') : events;
}

export async function readDemo(dir: string): Promise<Demo> {
  const read = (name: string): Promise<string> => readFile(path.join(dir, name), 'utf8');
  const state = JSON.parse(await read('state.json')) as { stages: StageRow[]; runs: RunRow[] };
  const output = (name: string): string => {
    const stage = state.stages.find((s) => s.name === name);
    if (stage === undefined) throw new Error(`見本の記録に段 ${name} がありません`);
    return stage.output;
  };
  const input = (await read(INPUT)).trim();
  const [requirements, design, red] = [output('requirements'), output('design'), output('red')];
  const texts = new Map(await Promise.all(state.stages.map(async (s) => [s.output, await read(s.output)] as const)));

  const verdicts = state.runs.filter((r) => r.verdict !== undefined);
  const traces = [...texts.get(requirements)!.matchAll(/^- \*\*(AC-\d+)\*\*：(.+)$/gm)].map(([, id, text]): Trace => ({
    id: id!,
    text: text!,
    test: unquote(rowOf(texts.get(design)!, id!, design)[1] ?? ''),
    red: rowOf(texts.get(red)!, id!, red)[2] ?? '',
    checks: verdicts.map((r) => {
      const failure = r.verdict!.failures.find((f) => f.criterion === id);
      return { attempt: r.attempt ?? 1, ok: failure === undefined, detail: failure?.detail ?? '' };
    }),
  }));
  if (traces.length === 0) throw new Error(`${requirements} に受け入れ基準（- **AC-01**：…）がありません`);

  return {
    request: input,
    traces,
    steps: [
      { key: 'input', label: '要件メモ', file: INPUT, html: renderMarkdown(input), review: false, events: [] },
      ...state.stages.map((s) => ({ key: s.name, label: s.label, file: s.output, html: renderMarkdown(texts.get(s.output)!), review: s.review, events: eventsOf(s.name, state.runs) })),
    ],
  };
}

// ---- HTML にする ----

/** 1 行の文。`…` だけを code にする。 */
const inline = (text: string): string => escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');

const svg = (body: string): string => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
// 線の形は Lucide（ISC。docs/design/LICENSE-lucide.txt）の check・x・undo-2・arrow-up-right
const ICON = {
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  out: svg('<path d="M7 7h10v10"/><path d="M7 17 17 7"/>'),
};

const EVENT_LOOK: Readonly<Record<EventKind, { icon: string; label: string; tone: string }>> = {
  done: { icon: ICON.check, label: '書いた', tone: 'quiet' },
  revise: { icon: ICON.undo, label: '人が修正を依頼', tone: 'warn' },
  approved: { icon: ICON.check, label: '承認', tone: 'ok' },
  fail: { icon: ICON.undo, label: '不合格。実装へ差し戻し', tone: 'bad' },
  pass: { icon: ICON.check, label: '合格', tone: 'ok' },
};

const tag = (tone: string, icon: string, label: string): string => `<span class="tag ${tone}">${icon}${label}</span>`;

function stepButton(step: Step, i: number): string {
  return `<li><button type="button" id="step-${step.key}" data-go="${i}"${i === 0 ? ' aria-current="step"' : ''}>`
    + `<span class="dot">${ICON.check}</span><span class="name">${escapeHtml(step.label)}</span>`
    + `<span class="cap">${CAPTIONS[step.key] ?? ''}</span></button></li>`;
}

function eventItem(event: { kind: EventKind; text: string }): string {
  const look = EVENT_LOOK[event.kind];
  const text = event.kind === 'approved' ? '' : `<span>${inline(event.text)}</span>`;
  return `<li>${tag(look.tone, look.icon, look.label)}${text}</li>`;
}

/** 主のボタンの文字。人の確認がある段は「承認して」を付ける。最後の段は、始めへ戻る。 */
function nextLabel(steps: readonly Step[], i: number): string {
  const next = steps[i + 1];
  if (next === undefined) return '始めから見る';
  return steps[i]!.review ? `承認して${next.label}へ` : `${next.label}へ進む`;
}

function stepPanel(steps: readonly Step[], i: number): string {
  const step = steps[i]!;
  const events = step.events.length === 0 ? '' : `<div class="log"><h4>この段で起きたこと</h4><ol>${step.events.map(eventItem).join('')}</ol></div>`;
  return `<article class="doc" data-panel="${i}" data-next="${escapeHtml(nextLabel(steps, i))}" aria-label="${escapeHtml(step.label)}の成果物"${i === 0 ? '' : ' hidden'}>`
    + `<p class="file"><code>${escapeHtml(step.file)}</code></p><div class="md">${step.html}</div>${events}</article>`;
}

function traceItem(trace: Trace, at: { test: number; red: number; check: number }): string {
  const checks = trace.checks
    .map((c) => `<span class="check">${c.attempt} 回目 ${c.ok ? tag('ok', ICON.check, '合格') : tag('bad', ICON.x, '不合格')}${c.detail === '' ? '' : `<span class="why">${inline(c.detail)}</span>`}</span>`)
    .join('');
  const [file, name] = trace.test.split('::');
  const row = (label: string, from: number, html: string): string => `<div data-from="${from}"><dt>${label}</dt><dd>${html}</dd></div>`;
  return `<li data-from="1"><p class="ac"><b>${escapeHtml(trace.id)}</b>${inline(trace.text)}</p><dl>`
    + row('テスト設計', at.test, `<code>${escapeHtml(name ?? trace.test)}</code>${name === undefined ? '' : `<span class="why">${escapeHtml(file!)}</span>`}`)
    + row('先に落とす', at.red, inline(trace.red))
    + row('検証', at.check, checks)
    + '</dl></li>';
}

const dataUri = (logo: string): string => `data:image/svg+xml,${encodeURIComponent(logo)}`;

const INSTALL = `git clone ${REPO_URL}.git
cd nok-pipe-in
python -m venv .venv
source .venv/bin/activate
pip install -e .
pipe-in --project ~/src/myapp --text "ユーザー一覧に CSV 出力ボタンを追加したい"`;

export function renderDemoPage(demo: Demo, logos: { light: string; dark: string }): string {
  const { steps } = demo;
  const at = (key: string): number => steps.findIndex((s) => s.key === key);
  const from = { test: at('design'), red: at('red'), check: at('test') };
  const first = SCREENS[0];
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; frame-src 'self'; base-uri 'none'; form-action 'none'";
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>pipe-in のデモ</title>
<meta name="description" content="要件メモが、要件定義・設計・テスト・実装・検証を通って動くコードになるまでを、見本の記録で 1 段ずつ見られます。">
<style>${DEMO_CSS}</style>
</head>
<body>
<header class="top wrap">
<span class="logo"><img class="on-light" src="${dataUri(logos.light)}" alt="pipe-in" width="106" height="40"><img class="on-dark" src="${dataUri(logos.dark)}" alt="pipe-in" width="106" height="40"></span>
<a class="ext" href="${REPO_URL}">GitHub${ICON.out}</a>
</header>
<main>
<section class="wrap intro">
<h1>ひとことの依頼が、<wbr>確かめ済みのコードになるまで</h1>
<p class="lead">pipe-in は、要件定義・テスト設計・実装・検証を Claude に順に任せ、区切りごとに人が確かめる道具です。</p>
</section>
<section class="wrap run" id="run" aria-labelledby="run-title">
<div class="ask"><h2 id="run-title">「${inline(demo.request)}」</h2><p class="small">見本の記録を 1 段ずつ進められます。Claude は動きません。</p></div>
<ol class="steps">${steps.map(stepButton).join('')}</ol>
<div class="bar"><h3 id="now" aria-live="polite">${escapeHtml(steps[0]!.label)}</h3><div class="acts"><button type="button" class="btn" id="prev" disabled>前の段へ</button><button type="button" class="btn main" id="next">${escapeHtml(nextLabel(steps, 0))}</button></div></div>
<div class="bench">
<div class="docs">${steps.map((_, i) => stepPanel(steps, i)).join('')}</div>
<aside class="thread" aria-labelledby="thread-title"><h3 id="thread-title">受け入れ基準とテストのつながり</h3>
<p class="empty" id="thread-empty">要件定義の段で、受け入れ基準が決まるとここに並びます。</p>
<ol>${demo.traces.map((t) => traceItem(t, from)).join('')}</ol></aside>
</div>
</section>
<section class="wrap screens" aria-labelledby="screens-title">
<h2 id="screens-title">VSCode の拡張で見る</h2>
<p>流している実行は、VSCode の中で見られます。下は、拡張の本物の画面に見本の記録を入れたものです。「保存」や「エディタで開く」のように VSCode の機能を使うボタンは、ここでは動きません。</p>
<div class="tabs" role="tablist" aria-label="画面の種類">${SCREENS.map((s, i) => `<button type="button" role="tab" id="tab-${s.key}" aria-controls="screen" aria-selected="${i === 0}"${i === 0 ? '' : ' tabindex="-1"'} data-light="screens/${s.light}.html" data-dark="screens/${s.dark}.html" data-note="${s.note}">${s.label}</button>`).join('')}</div>
<div class="screen" role="tabpanel" id="screen" aria-labelledby="tab-${first.key}"><div class="cap"><p id="screen-note">${first.note}</p><a class="ext" id="screen-open" href="screens/${first.light}.html" target="_blank" rel="noopener">広く開く${ICON.out}</a></div>
<iframe id="screen-frame" title="拡張の画面：${first.label}" loading="lazy"></iframe></div>
</section>
<section class="wrap start" aria-labelledby="start-title">
<h2 id="start-title">自分のプロジェクトで試す</h2>
<p>Python 3.11 以上と、Claude Code へのログイン（または API キー）が要ります。段ごとに Claude を呼ぶので、利用料がかかります。</p>
<div class="code"><button type="button" class="btn" id="copy">コピー</button><pre tabindex="0" aria-label="入れて流すコマンド"><code id="install">${escapeHtml(INSTALL)}</code></pre></div>
<p class="small">macOS と Linux の書き方です。Windows の手順と設定は <a href="${REPO_URL}#readme">README</a> にあります。</p>
</section>
</main>
<footer class="wrap"><p class="small">MIT ライセンス。このページの依頼・時間・判定はすべて見本です。</p></footer>
<script>${DEMO_SCRIPT}</script>
</body>
</html>
`;
}
