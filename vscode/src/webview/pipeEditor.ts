// パイプ作業台のパネルの中で動くスクリプト（esbuild で out/pipeEditor.js に束ねる）。
// ブロックを置く・動かす・プラグをコンセントに差してつなぐ・ブロック（1回分の依頼）を組み立てる・検査・書き出しの下見。
// 右クリックのメニュー・元に戻す/やり直し・履歴・複数選択・コピー/貼り付け・ケーブルに落として間に挟む。
// 判断（並び・つなぎ・検査・書き出し・ケーブルの通り道・メニューの項目・編集・履歴）は domain の関数に任せ、ここは画面の出し入れだけ。
// vscode は import しない（acquireVsCodeApi でやり取りする）。外から来た文字は esc を通す。
import {
  BLOCK_KINDS,
  END,
  KIND_LABEL,
  TERMINAL_SIZE,
  autoLayout,
  blockShape,
  blockSize,
  frameOf,
  freeSpot,
  membersOf,
  newStage,
  orderStages,
  pipeFiles,
  promptFileText,
  validatePipe,
} from '../domain/pipeModel.ts';
import type { BlockKind, FrameModel, PipeModel, Point, StageModel } from '../domain/pipeModel.ts';
import { settleOrder } from '../domain/pipeOrder.ts';
import { bandView, boundsOf, centerView, fitView, openView, reveal, zoomMode, zoomText } from '../domain/pipeView.ts';
import type { View } from '../domain/pipeView.ts';
import { farMap } from '../domain/pipeFar.ts';
import type { FarMap } from '../domain/pipeFar.ts';
import { blockRect, cablePath, emptySockets, layoutWires, nearestWire, smoothPath } from '../domain/pipeWires.ts';
import { dropTarget as blockAt } from '../domain/pipeDrop.ts';
import { restRope, ropeSettled, stepRope } from '../domain/cableRope.ts';
import type { Rope } from '../domain/cableRope.ts';
import type { Wire } from '../domain/pipeWires.ts';
import { insertBetween, plugIn, replug, unplug } from '../domain/pipeLinks.ts';
import { copyItems, deleteItems, isLoose, itemsInRect, pasteClip, pasteOffset, putInFrame, setAccess, setKind, takeOutOfFrame, unplugAll } from '../domain/pipeEdit.ts';
import type { Clip } from '../domain/pipeEdit.ts';
import { setCheck } from '../domain/pipeCheck.ts';
import { REVIEW_LABEL, askLines, blockCardHtml, nearBox, portNames, reviewMark } from '../view/blockCard.ts';
import { farSvg } from '../view/farSvg.ts';
import { checkBoxHtml } from '../view/checkHtml.ts';
import { estimateCost } from '../domain/costEstimate.ts';
import { costEstimateHtml } from '../view/costEstimateHtml.ts';
import { isAbsolutePath, MAX_TEXT_LENGTH, previewRunCommand } from '../domain/runCommand.ts';
import { decideRun, readRunContext } from '../domain/runDecision.ts';
import type { RunContext } from '../domain/runDecision.ts';
import { runInfoHtml } from '../view/runHtml.ts';
import { menuFor, menuKey, placeMenu } from '../domain/pipeMenu.ts';
import type { MenuItem, MenuPath, MenuTarget } from '../domain/pipeMenu.ts';
import { createHistory, jump, record, redo, undo } from '../domain/editHistory.ts';
import type { History } from '../domain/editHistory.ts';
import { VERSION_LIMIT } from '../domain/pipeVersions.ts';
import type { VersionEntry } from '../domain/pipeVersions.ts';
import { ICON, INSET, shapePath, shapeSvg, tokenSvg } from '../view/blockShape.ts';
import { plugSvg, socketSvg } from '../view/plugSvg.ts';
import { renderExternalBanner } from '../view/externalHtml.ts';
import type { BannerState } from '../view/externalHtml.ts';
import type { DiffItem } from '../domain/pipeDiff.ts';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

// ---- 形とアイコン ----------------------------------------------------------------

const KIND_HINT: Record<BlockKind, string> = {
  research: '読んでまとめる', agent: 'サブエージェントを使う', docs: '文書や図を書く', tests: 'テストを書く', code: '製品コードを書く',
  verify: '判定して戻す', branch: '行き先を選ぶ', outside: 'Web・MCP を使う',
};
const PLUG = '<svg viewBox="0 0 30 22" aria-hidden="true"><rect class="pb" x="1" y="3" width="17" height="16" rx="4"/><rect class="pp" x="18" y="6" width="10" height="3"/><rect class="pp" x="18" y="13" width="10" height="3"/></svg>';
const THINKING: [string, string][] = [['', '既定'], ['4000', '少なめ（4,000）'], ['16000', '多め（16,000）'], ['32000', '最大（32,000）']];

// ---- 状態 ------------------------------------------------------------------

type Selection = { type: 'stage'; id: string } | { type: 'frame'; id: string } | { type: 'edge'; wire: Wire } | { type: 'pipe' };
const st: {
  m: PipeModel | null; sel: Selection; view: { x: number; y: number; z: number }; tab: 'block' | 'check' | 'files' | 'history'; dirty: boolean; viewMoved: boolean;
  /** 抜いて手に持っているケーブル（wireKey）。そのケーブルは描かず、コンセントは空きにする */
  lifted: string | null;
  /** 差したばかりのケーブル（元と先）。次に描くとき、プラグを押し込む動きを付ける */
  snapped: { from: string; to: string } | null;
  /** 選んでいる段・枠の id（2つ以上なら複数選択） */
  picked: string[];
  /** 写したもの（Ctrl+C）と、それを貼った回数（貼るたびに少しずつずらす） */
  clip: Clip | null;
  pasted: number;
  /** 保存済みの段の name（指示文を開けるもの） */
  savedNames: string[];
  versions: VersionEntry[];
  /** 間に挟む先として目立たせているケーブル（wireKey） */
  dropWire: string | null;
  /** 保存先のフォルダ名（拡張が知らせてくる。見せるだけ） */
  folder: string;
  /** 費用の目安に使う今日（来る前は null＝古さを見ない）と、前の実績（ドル。無ければ null）。拡張が開いたときに一度だけ知らせてくる（D0066） */
  estimate: { today: string | null; actualUsd: number | null };
  /** 「費用の目安」の節を開いているか（欄の作り直しをまたいで覚える） */
  costOpen: boolean;
  /** 「流す」を押してよいかの今の事実（拡張が知らせてくる。来る前は null）。依頼メモは #run-text の値そのもので、ここには持たない（D0078） */
  run: { ctx: RunContext | null };
} = {
  m: null, sel: { type: 'pipe' }, view: { x: 30, y: 30, z: 0.8 }, tab: 'block', dirty: false, viewMoved: false, lifted: null, snapped: null,
  picked: [], clip: null, pasted: 0, savedNames: [], versions: [], dropWire: null, folder: '', estimate: { today: null, actualUsd: null }, costOpen: false, run: { ctx: null },
};
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const esc = (t: unknown): string => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const model = (): PipeModel => st.m as PipeModel;
const stageById = (id: string): StageModel | undefined => model().stages.find((s) => s.id === id);
const frameById = (id: string): FrameModel | undefined => model().frames.find((f) => f.id === id);
/** 引いて見ているとき（俯瞰）。見て回るだけで、組む操作はしない（D0110） */
const isFar = (): boolean => zoomMode(st.view.z) === 'far';
const isTerm = (id: string): boolean => id === 'start' || id === END;
const toast = (t: string): void => { $('toast').textContent = t; };
let uid = 0;
const nid = (p: string): string => `${p}${Date.now().toString(36)}${++uid}`;

// ---- 元に戻す・やり直し・保存していない印 ----------------------------------------------

let hist: History = createHistory('');
/** 保存したとき（開いたとき）の形。今の形と違えば、保存していない変更がある */
let savedSnap = '';
/** 保存を押したときの形（保存できたら savedSnap にする） */
let savingSnap = '';
let stateTimer: ReturnType<typeof setTimeout> | undefined;
const snapNow = (): string => JSON.stringify(st.m);

/** 保存していない印を付け直し、拡張に知らせる（タブ名の ● と、閉じたときの下書きのため。続けて打つ間は 300ms まとめる） */
function syncDirty(): void {
  const dirty = st.m !== null && snapNow() !== savedSnap;
  st.dirty = dirty;
  ($('save') as HTMLButtonElement).textContent = dirty ? '保存 ●' : '保存';
  if (stateTimer !== undefined) clearTimeout(stateTimer);
  stateTimer = setTimeout(() => postState(), 300);
  refreshRun();
}

/** 待っている送信を止めて、保存していない印を今すぐ拡張へ知らせる（「流す」の前にも使う。拡張の「保存していない変更がある」を最新にするため） */
function postState(): void {
  if (stateTimer !== undefined) clearTimeout(stateTimer);
  vscode.postMessage(st.dirty ? { type: 'state', dirty: true, model: st.m } : { type: 'state', dirty: false });
}

/** 実行ファイルのパスの形から OS の種類を決める（Windows の絶対パスと posix の絶対パスは重ならない） */
const osOf = (file: string): 'windows' | 'posix' => (isAbsolutePath('windows', file) ? 'windows' : 'posix');

/**
 * 「流す」の節を作り直す（保存していない印が変わるたび・依頼メモを打つたび・拡張から事実が来たとき）。見せるだけで、拡張へは何も送らない。
 * 流してよいかは domain の decideRun（拡張も同じ関数で、自分の持つ値でもう一度判断する）。同じ理由を2か所に出さない。
 */
function refreshRun(): void {
  const ctx = st.run.ctx;
  const text = ($('run-text') as HTMLTextAreaElement).value;
  const decision = ctx === null ? { ok: false as const, reason: '読み込んでいます…' } : decideRun(ctx, st.dirty, text);
  const block = 'block' in decision ? decision.block : null;
  let command: { command: string; args: string[]; placeholder: boolean } | null = null;
  let commandNote: string | null = null;
  let reason: string | null = decision.ok ? null : decision.reason;
  if (ctx !== null) {
    if (ctx.pipeDir !== null && ctx.project !== null && ctx.executable.ok) {
      const shown = previewRunCommand({ os: osOf(ctx.executable.path), executable: ctx.executable.path, pipeDir: ctx.pipeDir, project: ctx.project, input: ctx.input, text });
      if (shown.ok) command = { command: shown.command, args: shown.args, placeholder: shown.placeholder };
    }
    if (!ctx.executable.ok) {
      // 実行ファイルが決まらない理由は、コマンドの形の欄にだけ出す（下の理由の行には出さない）
      commandNote = ctx.executable.reason;
      if (block === 'noExecutable') reason = null;
    } else if (block === 'notSaved') {
      commandNote = '保存すると、起こすコマンドの形が見えます';
    }
  }
  const count = ctx === null || ctx.input === 'none' ? null : { length: text.length, limit: MAX_TEXT_LENGTH };
  $('run-text-wrap').hidden = ctx !== null && ctx.input === 'none';
  $('run-info').innerHTML = runInfoHtml({ command, commandNote, reason, count });
  ($('run-go') as HTMLButtonElement).disabled = !decision.ok;
}
$('run-text').addEventListener('input', refreshRun);
$('run-go').addEventListener('click', () => {
  const text = ($('run-text') as HTMLTextAreaElement).value;
  postState();
  vscode.postMessage({ type: 'run', text });
});

/** 1手として積む。label は履歴の一覧に出す文。key が同じ手が続けば（同じ欄に続けて打つなど）1手にまとめる */
function changed(label: string, key?: string): void {
  if (!st.m) return;
  record(hist, label, snapNow(), key);
  syncDirty();
  if (st.tab === 'history') renderPane();
  refreshEstimate();
}

/**
 * 「費用の目安」の節だけを作り直す（段・パイプを編集するたび）。右の欄全体は作り直さない（打っている入力欄のフォーカスを失わないため）。
 * 節は「ブロック」のタブの末尾の入れ物 #cost-slot に入れる。計算は domain の estimateCost（本体と同じ決まり）。
 */
function refreshEstimate(): void {
  const slot = document.getElementById('cost-slot');
  if (!slot || !st.m) return;
  const stages = model().stages.map((s) => ({
    name: s.name, model: s.model, maxTurns: s.maxTurns, maxBudget: s.maxBudget, maxRetries: s.check.on ? s.check.maxRetries : 0,
  }));
  slot.innerHTML = costEstimateHtml(estimateCost(stages, st.estimate.today), st.estimate.actualUsd);
  const box = slot.querySelector('details');
  if (box) box.open = st.costOpen;
}

/** 写しの形に戻す（元に戻す・やり直し・履歴の時点）。選んでいたものが無くなっていれば外す */
function restore(snap: string | null): void {
  if (snap === null) return;
  st.m = JSON.parse(snap) as PipeModel;
  const m = model(), has = (id: string): boolean => m.stages.some((s) => s.id === id) || m.frames.some((f) => f.id === id);
  if ((st.sel.type === 'stage' || st.sel.type === 'frame') && !has(st.sel.id)) st.sel = { type: 'pipe' };
  if (st.sel.type === 'edge') st.sel = { type: 'pipe' };
  st.picked = st.picked.filter(has);
  syncDirty();
  render();
}
const picks = (): string[] => (st.picked.length ? st.picked : st.sel.type === 'stage' || st.sel.type === 'frame' ? [st.sel.id] : []);
const isPicked = (id: string): boolean => st.picked.includes(id) || ((st.sel.type === 'stage' || st.sel.type === 'frame') && st.sel.id === id);
/** 1つだけ選ぶ（複数選択はやめる） */
function selectOne(sel: Selection): void {
  st.sel = sel;
  st.picked = sel.type === 'stage' || sel.type === 'frame' ? [sel.id] : [];
  if (sel.type !== 'pipe') st.tab = st.tab === 'history' ? 'history' : 'block';
}

// ---- 路線図 ------------------------------------------------------------------

/** 段か枠から、もう次へ進むケーブルが出ているか。出ていれば、新しく引くプラグは右へよける */
const isWired = (id: string): boolean => { const s = stageById(id); return s ? s.next !== null || s.routes.length > 0 : (frameById(id)?.next ?? null) !== null; };

function stageHtml(s: StageModel, n: number): string {
  const m = model(), shape = blockShape(s.kind), z = blockSize(s.kind);
  const inFrame = frameOf(m, s) !== null, wired = isWired(s.id);
  const cls = [shape, isPicked(s.id) ? 'sel' : '', inFrame ? 'in-frame' : '', wired ? 'wired' : inFrame ? '' : 'free'].join(' ');
  return `<div class="node ${cls}" data-id="${esc(s.id)}" tabindex="0" role="button" aria-label="${n} 番 ${esc(s.label)}（${KIND_LABEL[s.kind]}）">
    ${shapeSvg(shape, z.w, z.h)}
    ${blockCardHtml(m, s, n, ICON[s.kind])}
    ${inFrame ? '' : `<span class="port" data-port="${esc(s.id)}" title="引っぱって、ほかのブロックのコンセントに差す">${PLUG}</span>`}</div>`;
}

function termHtml(id: 'start' | 'end'): string {
  const { w, h } = TERMINAL_SIZE;
  const title = id === 'end' ? 'パイプの終わり' : model().input === 'none' ? '依頼メモなしで始まります' : '依頼メモ（00_input.md）を渡して始まります';
  return `<div class="node term" data-id="${id}" title="${title}">${shapeSvg('terminal', w, h)}
    <div class="body"><span class="lb">${id === 'start' ? '始まり' : '終わり'}</span></div></div>`;
}

function renderWorld(): void {
  const m = model(), ord = orderStages(m);
  let html = '';
  for (const f of m.frames) {
    const sel = isPicked(f.id) ? ' sel' : '';
    html += `<div class="frame${sel}${f.next ? ' wired' : ' free'}" data-id="${esc(f.id)}">
      <span class="ftab" data-drag="frame">並列 · ${esc(f.name)}</span><span class="resize" data-drag="resize" aria-label="大きさを変える"></span>
      <span class="port" data-port="${esc(f.id)}" title="引っぱって、枠のあとの段のコンセントに差す">${PLUG}</span></div>`;
  }
  m.stages.forEach((s) => { html += stageHtml(s, ord.indexOf(s) + 1); });
  html += termHtml('start') + termHtml('end');
  html += '<svg class="wires" id="wires" width="1" height="1"></svg>';
  // 手に持っているケーブルは、ブロックより上の層（中は drawRope が描く）
  html += '<svg class="wires hand" width="1" height="1"><g class="in-hand" id="in-hand"></g></svg>';
  $('world').innerHTML = html;
  place();
  drawWires();
  farZ = 0; // 形が変わったので、俯瞰の図も描き直す
  applyView();
}

/** 枠の中の段なら、その枠の id（次の段のケーブルは、枠のコンセントに差さる） */
function outerId(id: string): string {
  const s = stageById(id);
  return (s && frameOf(model(), s)?.id) ?? id;
}
/** 位置・大きさ・中の余白は、描いたあとに CSSOM で入れる（パネルの CSP は HTML に書いたインラインの style 属性を捨てるため） */
function place(): void {
  const m = model(), px = (v: number): string => `${v}px`, z = st.view.z, near = zoomMode(z) === 'near';
  placedZ = near ? z : 1;
  document.querySelectorAll<HTMLElement>('#world > [data-id]').forEach((el) => {
    const id = el.dataset.id!, r = blockRect(m, id);
    Object.assign(el.style, { left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });
    const s = stageById(id), body = el.querySelector<HTMLElement>(':scope > .body');
    if (body && s && near) {
      // 寄ったとき：字は 100% と同じ大きさのまま、大きくなったカードの中に置く（CSS が図の拡大を打ち消す）
      const b = nearBox(s.kind, z);
      Object.assign(body.style, { left: px(b.x / z), top: px(b.y / z), right: 'auto', bottom: 'auto', width: px(b.w), height: px(b.h) });
      el.dataset.lines = String(askLines(s.kind, z));
    } else if (body) {
      const [t, rt, b, l] = INSET[s ? blockShape(s.kind) : 'terminal'];
      Object.assign(body.style, { top: px(t), right: px(rt), bottom: px(b), left: px(l), width: '', height: '' });
    }
  });
}

const angleOf = (pts: Point[]): number => {
  const a = pts[pts.length - 2]!, b = pts[pts.length - 1]!;
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
};
function backOff(pts: Point[], d: number): Point[] {
  const out = pts.map((p) => ({ ...p })), a = out[out.length - 2]!, b = out[out.length - 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len > d) { b.x -= ((b.x - a.x) * d) / len; b.y -= ((b.y - a.y) * d) / len; }
  return out;
}
/** 札の幅（12px の字。漢字とかなは 12px、英数字は 7px と見なす） */
const tagWidth = (text: string): number => [...text].reduce((n, c) => n + (c.charCodeAt(0) < 0x80 ? 7 : 12), 16);
/** ケーブルの上に重ねる札。(x, y) は真ん中 */
const tagSvg = (cls: string, x: number, y: number, text: string): string => {
  const w = tagWidth(text);
  return `<g class="tag ${cls}" transform="translate(${x} ${y})"><g><rect x="${-w / 2}" y="-10" width="${w}" height="20" rx="10"/><text y="4.5" text-anchor="middle">${esc(text)}</text></g></g>`;
};
/** 分岐の名札：横へ出るケーブルはその線の上、真下へ出るケーブルは線の右 */
function routeTag(w: Wire): string {
  const text = w.label ?? '', a = w.points[0]!, b = w.points[1]!, half = tagWidth(text) / 2;
  if (Math.abs(b.y - a.y) < Math.abs(b.x - a.x)) return tagSvg('route', a.x + Math.sign(b.x - a.x) * (half + 12), a.y, text);
  return tagSvg('route', a.x + half + 10, a.y + 14, text);
}
const wireKey = (w: Wire): string => `${w.kind}:${w.from}:${w.to}:${w.label ?? ''}`;
let wires: Wire[] = [];

function drawWires(): void {
  const svg = document.getElementById('wires');
  if (!svg) return;
  const m = model();
  // つながっていない段を引いている間は、その段をよけない（ケーブルが逃げると、間に挟めなくなるため）
  wires = layoutWires(m, act?.type === 'move' && act.loose ? { ignore: act.id } : {});
  let cables = '', hits = '', tags = '', sockets = '', plugs = '';
  wires.forEach((w, i) => {
    if (wireKey(w) === st.lifted) return;
    const sel = (st.sel.type === 'edge' && wireKey(st.sel.wire) === wireKey(w) ? ' sel' : '') + (st.dropWire === wireKey(w) ? ' drop' : '');
    // 通り道の角を大きく回る、流線型の曲線で描く
    const d = cablePath(backOff(w.points, 20));
    if (w.kind !== 'return') cables += `<path class="cable-out${st.dropWire === wireKey(w) ? ' drop' : ''}" d="${d}"/>`;
    cables += `<path class="wire ${w.kind}${sel}" d="${d}"/>`;
    if (w.kind !== 'start') {
      // 当たり判定はプラグの手前で止める（プラグは掴んで抜き差しするため）
      hits += `<path class="wire-hit" data-edge="${i}" d="${cablePath(backOff(w.points, 16))}"/>`;
      cables += `<circle class="bush" cx="${w.points[0]!.x}" cy="${w.points[0]!.y}" r="4"/>`;
    }
    const end = w.points[w.points.length - 1]!, ang = angleOf(w.points);
    sockets += socketSvg(end.x, end.y, ang, true);
    const snapped = st.snapped !== null && st.snapped.from === (w.owner ?? w.from) && (st.snapped.to === w.to || outerId(st.snapped.to) === w.to);
    plugs += plugSvg(end.x, end.y, ang, w.kind, 'in', { grab: w.kind === 'start' ? undefined : i, snap: snapped });
    if (w.kind === 'route' && w.label) tags += routeTag(w);
    const mark = reviewMark(m, w);
    if (mark) tags += tagSvg('review', mark.x, mark.y, REVIEW_LABEL);
  });
  // まだ何も差さっていないコンセントも出しておく（どこに差せばいいかがわかるように）
  for (const e of emptySockets(m, wires.filter((w) => wireKey(w) !== st.lifted))) sockets += socketSvg(e.x, e.y, 90, false);
  // ケーブルの当たり判定（透明）の上にプラグを置いて、近くを通るケーブルがあってもプラグを掴めるようにする。
  // プラグのあとにコンセントを描いて、差さったプラグの刃をコンセントの中に隠す
  // 差し口の名前は、寄ったときだけ見せる（CSS）
  const names = portNames(m, wires).map((n) => `<g class="pname" transform="translate(${n.x} ${n.y})"><text y="5" text-anchor="${n.align === 'left' ? 'start' : 'end'}">${n.text}</text></g>`).join('');
  svg.innerHTML = cables + hits + plugs + sockets + tags + names;
  drawRope();
}

// ---- 手に持っているケーブル：ひもとして動かす（D0007） --------------------------------

const ROPE_N = 16;
/** 手に持っているケーブル。a は元の点、hand は手元。raf は予約している画面の更新（0 なら予約なし） */
let rope: { r: Rope; a: Point; hand: Point; last: number; raf: number } | null = null;
const reduceMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** 手に持っているケーブルだけを描き直す（置いたケーブルの通り道は計算し直さない） */
function drawRope(): void {
  const g = document.getElementById('in-hand');
  if (!g) return;
  if (!rope) { g.innerHTML = ''; return; }
  const pts = rope.r.pts, d = smoothPath(backOff(pts, 20));
  // プラグの向きは、ひもの先の向き（先が縮んで向きが決まらないときは、元の点から手元への向き）
  const n = pts.length, tail = n > 2 && Math.hypot(pts[n - 1]!.x - pts[n - 2]!.x, pts[n - 1]!.y - pts[n - 2]!.y) > 0.5 ? pts : [rope.a, rope.hand];
  g.innerHTML = `<path class="cable-out" d="${d}"/><path class="wire temp" d="${d}"/>${plugSvg(rope.hand.x, rope.hand.y, angleOf(tail), 'temp', 'loose')}`;
}
function startRope(a: Point, hand: Point): void {
  stopRope();
  rope = { r: restRope(a, hand, ROPE_N), a, hand, last: 0, raf: 0 };
  drawRope();
}
/** 手元が動いた。動きを減らす設定なら、まっすぐな形をその場で描く。そうでなければ、ひもを進める予約をする */
function moveRope(hand: Point): void {
  if (!rope) return;
  rope.hand = hand;
  if (reduceMotion()) { rope.r = restRope(rope.a, hand, ROPE_N); drawRope(); return; }
  if (!rope.raf) { rope.last = 0; rope.raf = requestAnimationFrame(tickRope); }
}
function tickRope(t: number): void {
  if (!rope) return;
  const dt = rope.last ? (t - rope.last) / 1000 : 1 / 60;
  rope.last = t;
  rope.raf = 0;
  const next = stepRope(rope.r, rope.a, rope.hand, dt), still = ropeSettled(rope.r, next);
  rope.r = next;
  drawRope();
  // 揺れが収まったら予約をやめる（動いていないときに更新を回し続けない）。手元がまた動けば moveRope が予約し直す
  if (!still) rope.raf = requestAnimationFrame(tickRope);
}
function stopRope(): void {
  if (rope?.raf) cancelAnimationFrame(rope.raf);
  rope = null;
  drawRope();
}
/** 離した点・重ねている点から、差す先を決める（コンセントの上でも差さる。ゆとりは画面の 8px） */
const dropAt = (p: Point): string | null => blockAt(model(), wires, p, 8 / st.view.z);

/** カードの字を、どの倍率に合わせて置いてあるか（寄っていないときは 1） */
let placedZ = 1;
/** 俯瞰の図を、どの倍率で描いてあるか（0 なら、まだ描いていないか、形が変わった） */
let farZ = 0;
let farNow: FarMap | null = null;
const FAR_HINT = '引いて見ています。帯の名前を押すとそこへ寄り、駅を続けて 2 回押すと 100% で開きます';
const PLUG_HINT = 'ブロックの下のプラグを引っぱって、ほかのブロックの上のコンセントに差すと、つながります。右クリックでメニューが出ます';
const LOOK_ONLY = '引いているあいだは、見て回るだけです。組むときは 70% 以上に寄ってください';

/** 今の倍率で、俯瞰の図を描く。倍率も形も変わっていなければ何もしない（動かすだけなら描き直さない） */
function drawFar(): void {
  if (farZ === st.view.z) return;
  const el = $('far'), focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-far]')?.dataset.far;
  farZ = st.view.z;
  farNow = farMap(model(), wires, farZ);
  el.innerHTML = farSvg(farNow, picks());
  el.style.setProperty('--thin', String(farNow.scale));
  if (focus) el.querySelector<SVGGElement>(`[data-far="${CSS.escape(focus)}"]`)?.focus();
}

/** 見る所と倍率を画面に反映する。見せ方（俯瞰・ふだん・寄る）は倍率だけで決まる */
function applyView(): void {
  const { x, y, z } = st.view, mode = zoomMode(z), was = area.dataset.zoom;
  area.dataset.zoom = mode;
  const world = $('world');
  world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  if (mode === 'near') world.style.setProperty('--z', String(z));
  if (placedZ !== (mode === 'near' ? z : 1)) place();
  if (mode === 'far') drawFar();
  // 俯瞰を抜けるときに薄れていく図も、同じ所に重ねておく
  $('far').style.transform = `translate(${x}px, ${y}px) scale(${farZ ? z / farZ : 1})`;
  $('zoom').textContent = zoomText(z);
  if (mode === 'far' && was !== 'far') toast(FAR_HINT);
  else if (mode !== 'far' && $('toast').textContent === FAR_HINT) toast(PLUG_HINT);
}
/** 見る所を変える（自分で動かしたのと同じ扱い） */
function goTo(v: View): void {
  st.view = v;
  st.viewMoved = true;
  applyView();
}

let lastTap = { id: '', t: 0 };
/** 俯瞰で押した：駅ならその段を選ぶ（続けて 2 回なら 100% で開く）。帯ならそこへ寄る。何も無い所なら選ぶのをやめる */
function tapFar(id: string | null, band: string | null, again = false): void {
  if (id !== null) {
    const now = performance.now(), twice = again || (lastTap.id === id && now - lastTap.t < 450);
    lastTap = { id, t: now };
    if (twice) { goTo(centerView(blockRect(model(), id), areaSize())); return; }
    selectOne({ type: 'stage', id });
    render();
  } else if (band !== null && farNow?.bands[+band]) goTo(bandView(farNow.bands[+band]!.rect, areaSize()));
  else { selectOne({ type: 'pipe' }); render(); }
}
/** 俯瞰の図で、押した所にある駅と帯 */
const farTarget = (el: Element): { id: string | null; band: string | null } => ({
  id: el.closest<SVGElement>('[data-far]')?.dataset.far ?? null, band: el.closest<SVGElement>('[data-band]')?.dataset.band ?? null,
});

// ---- 右のパネル --------------------------------------------------------------

const opt = (list: [string, string][], v: string): string =>
  list.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('');
const current = (): StageModel | undefined => (st.sel.type === 'stage' ? stageById(st.sel.id) : undefined);

function delivered(s: StageModel): string {
  // 本体の pipe/specs.py の stage_prompt と同じ組み立て
  const m = model(), ord = orderStages(m), i = ord.indexOf(s), w = `docs/pipeline/${m.name}`, f = frameOf(m, s);
  const given = [...(m.input !== 'none' ? [`- 依頼メモ: \`${w}/00_input.md\``] : []),
    ...ord.slice(0, i).filter((x) => !f || frameOf(m, x) !== f).map((x) => `- ${x.label}の成果物: \`${w}/${x.output}\``)];
  const L = [promptFileText(s).trim(), ''];
  if (given.length) L.push('## 渡すもの', '', '先に読んでください。', '', ...given, '');
  L.push('## 書くもの', '', `成果物を \`${w}/${s.output}\` に書いてください。`);
  if (s.access === 'docs' && s.docsDir) L.push(`図や文書のファイルは \`${s.docsDir}/\` の下に置き、成果物からリンクしてください。`);
  if (s.check.on && s.check.verdict) L.push('最後に、判定（status: pass / fail・summary・problems）を構造化出力で返してください。');
  if (s.routes.length) L.push(`最後に、次に進む先を choice（${s.routes.map((r) => r.key).join(' / ')} のどれか）で返してください。`);
  if (s.systemAppend.trim()) L.push('', '（この段の決まり）', s.systemAppend.trim());
  return L.join('\n');
}

function sdkPane(s: StageModel): string {
  const open = s.permissionMode || s.thinking || s.agents.length || s.mcpServers.length || s.systemAppend || s.addDirs.length || s.fallbackModel;
  return `<details class="box"${open ? ' open' : ''}><summary>Agent SDK の設定</summary>
    <div class="row2">
      <label class="field">許可のモード permission_mode<select id="b-perm">${opt([['', '既定（default）'], ['acceptEdits', '書き込みを自動で許す'], ['plan', '計画だけ（何も変えない）']], s.permissionMode)}</select></label>
      <label class="field">考える量 max_thinking_tokens<select id="b-think">${opt(THINKING, s.thinking ? String(s.thinking) : '')}</select></label>
      <label class="field">予備のモデル fallback_model<select id="b-fallback">${opt([['', 'なし'], ['sonnet', 'sonnet'], ['haiku', 'haiku']], s.fallbackModel)}</select></label>
      <label class="field">費用の上限（USD）max_budget_usd<input type="number" id="b-budget" min="0" step="0.1" value="${s.maxBudget ?? ''}" placeholder="なし"></label>
    </div>
    <label class="field">この段の決まり system_append<textarea id="b-sysappend" rows="2" placeholder="例：日本語で、表を使って書く">${esc(s.systemAppend)}</textarea></label>
    <label class="field">追加で読めるフォルダ add_dirs（1行に1つ。プロジェクトからの相対パス）<textarea id="b-adddirs" rows="2">${esc(s.addDirs.join('\n'))}</textarea></label>
    <div class="field">サブエージェント agents
      ${s.agents.map((a, j) => `<div class="card">
        <div class="row"><label class="field">名前<input class="mono" data-agent="${j}" data-f="name" value="${esc(a.name)}"></label>
          <label class="field">使える道具（, 区切り）<input class="mono" data-agent="${j}" data-f="tools" value="${esc(a.tools.join(', '))}"></label>
          <button type="button" class="x" data-agentdel="${j}" aria-label="消す">×</button></div>
        <label class="field">いつ任せるか description<input data-agent="${j}" data-f="description" value="${esc(a.description)}"></label>
        <label class="field">サブエージェントへの指示 prompt<textarea rows="2" data-agent="${j}" data-f="prompt">${esc(a.prompt)}</textarea></label>
        <label class="field">モデル model<select data-agent="${j}" data-f="model">${opt([['', '段と同じ'], ['opus', 'opus'], ['sonnet', 'sonnet'], ['haiku', 'haiku']], a.model)}</select></label></div>`).join('')}
      <button type="button" class="btn small" id="agent-add">＋ サブエージェントを足す</button>
    </div>
    <div class="field">MCP サーバー mcp_servers
      ${s.mcpServers.map((srv, j) => `<div class="card"><div class="row">
        <label class="field">名前<input class="mono" data-mcps="${j}" data-f="name" value="${esc(srv.name)}"></label>
        <label class="field">つなぎ方<select data-mcps="${j}" data-f="type">${opt([['stdio', 'stdio（コマンド）'], ['http', 'http'], ['sse', 'sse']], srv.type)}</select></label>
        <button type="button" class="x" data-mcpsdel="${j}" aria-label="消す">×</button></div>
        ${srv.type === 'stdio'
          ? `<label class="field">起動するコマンド<input class="mono" data-mcps="${j}" data-f="command" value="${esc(srv.command)}"></label>
             <label class="field">引数（空白区切り）<input class="mono" data-mcps="${j}" data-f="args" value="${esc(srv.args.join(' '))}"></label>`
          : `<label class="field">URL<input class="mono" data-mcps="${j}" data-f="url" value="${esc(srv.url)}"></label>`}</div>`).join('')}
      <button type="button" class="btn small" id="mcps-add">＋ MCP サーバーを足す</button>
    </div>
    <label class="field">使う MCP の道具 mcp（1行に1つ。mcp__<サーバー>__<道具>）<textarea id="b-mcp" rows="2">${esc(s.mcp.join('\n'))}</textarea></label>
  </details>`;
}

function blockPane(): string {
  const m = model();
  if (st.picked.length > 1) {
    const names = st.picked.map((id) => stageById(id)?.label ?? (frameById(id) ? `並列の枠「${frameById(id)!.name}」` : '')).filter(Boolean);
    return `<p class="note">${st.picked.length} 個を選んでいます：${names.map(esc).join('、')}</p>
      <p class="note">どれかを引くと、まとめて動きます。右クリックで、まとめて複製・枠に入れる・消すができます。Shift+クリックで足したり外したりできます。</p>
      <button type="button" class="btn" id="del-sel">${st.picked.length} 個を消す</button>`;
  }
  if (st.sel.type === 'frame') {
    const f = frameById(st.sel.id)!;
    return `<div class="bhead"><svg class="mini" viewBox="0 0 64 40"><rect class="sh" x="2" y="2" width="60" height="36" rx="10"/></svg><div class="t"><input id="fr-name" class="mono" value="${esc(f.name)}" aria-label="枠の名前（group）"></div></div>
      <p class="note">枠の中に置いた段は、同時に流れます（group = "${esc(f.name)}"）。枠の中の段は、人の確認・分岐・ほかへのつなぎを持てません。判定に通らなければ、その段だけをやり直します。</p>
      <p class="note">中の段：${membersOf(m, f).map((s) => esc(s.label)).join('、') || 'まだありません'}</p>
      <button type="button" class="btn" id="del-sel">枠を消す（中の段は残す）</button>`;
  }
  if (st.sel.type === 'edge') return '<p class="note">ケーブルを選んでいます。抜くときは Delete キーか、下のボタンを押してください。</p><button type="button" class="btn" id="del-sel">このケーブルを抜く</button>';
  const s = current();
  if (!s) return pipePane();
  const ord = orderStages(m), i = ord.indexOf(s), f = frameOf(m, s), shape = blockShape(s.kind), z = blockSize(s.kind);
  const prev = ord.slice(0, i).filter((x) => !f || frameOf(m, x) !== f);
  const mini = shapePath(shape, z.w, z.h);
  return `
    <div class="bhead"><svg class="mini" viewBox="-2 -2 ${z.w + 4} ${z.h + 4}"><path class="sh" d="${mini.outer}"/>${mini.inner ? `<path class="sh hollow" d="${mini.inner}"/>` : ''}</svg>
      <div class="t"><input id="b-label" value="${esc(s.label)}" aria-label="ブロックの名前"><input id="b-name" class="mono" value="${esc(s.name)}" aria-label="name（英小文字）"></div>
      <select id="b-kind" aria-label="ブロックの種類">${opt(BLOCK_KINDS.map((k) => [k, KIND_LABEL[k]]), s.kind)}</select></div>
    <div class="composer">
      <div class="lane"><span class="k">渡すもの</span>
        ${m.input !== 'none' ? '<span class="ref auto">@依頼メモ</span>' : ''}
        ${prev.map((x) => `<span class="ref auto">@${esc(x.output)}</span>`).join('')}
        ${s.refs.map((r, j) => `<span class="ref">@${esc(r)}<button type="button" data-unref="${j}" aria-label="外す">×</button></span>`).join('')}
        <input class="ref-add" id="b-ref" placeholder="＋ ファイルやフォルダ（Enter）" aria-label="渡すファイルを足す">
      </div>
      <textarea id="b-prompt" aria-label="このブロックで頼むこと" placeholder="このブロックで Claude に頼むことを書きます">${esc(s.prompt)}</textarea>
      <div class="bar">
        <label class="pill">モデル<select id="b-model">${opt([['', '既定'], ['opus', 'opus'], ['sonnet', 'sonnet'], ['haiku', 'haiku']], s.model)}</select></label>
        <label class="pill">書ける<select id="b-access">${opt([['read', 'read（成果物だけ）'], ['docs', 'docs（文書のフォルダ）'], ['tests', 'tests（テスト）'], ['code', 'code（製品コード）']], s.access)}</select></label>
        <label class="pill toggle${s.bash ? ' on' : ''}"><input type="checkbox" id="b-bash"${s.bash ? ' checked' : ''}>Bash</label>
        <label class="pill">Web<select id="b-web">${opt([['off', '使わない'], ['domains', '決めた所だけ'], ['all', '取得と検索']], s.web)}</select></label>
        <label class="pill">ターン<input type="number" id="b-turns" min="1" max="500" value="${s.maxTurns}"></label>
      </div>
    </div>
    <div class="box"><h3>返すもの</h3>
      <div class="rgrid">
        <label class="field">成果物<input id="b-output" class="mono" value="${esc(s.output)}"></label>
        ${f ? '' : `<label class="pill toggle${s.review ? ' on' : ''}"><input type="checkbox" id="b-review"${s.review ? ' checked' : ''}>このあと人が確認</label>`}
      </div>
      ${s.routes.length || s.kind === 'branch' ? `<div class="field">分岐の選択肢（choice）<div class="choices">${s.routes.map((r, j) => `<span class="choice"><input data-rkey="${j}" value="${esc(r.key)}" aria-label="選択肢の名前"><span>→ ${esc(r.to === END ? '終わり' : stageById(r.to)?.label ?? frameById(r.to)?.name ?? '')}</span><button type="button" data-rdel="${j}" aria-label="消す">×</button></span>`).join('') || '<span class="note">ブロックの下のプラグを行き先に差すと、選択肢が増えます</span>'}</div></div>` : ''}
    </div>
    ${checkBoxHtml(m, s)}
    ${s.access !== 'read' || s.web === 'domains' ? `<div class="box"><h3>書き込みと取得の範囲</h3>
      ${s.access === 'docs' ? `<label class="field">文書のフォルダ docs_dir<input id="b-docs" class="mono" value="${esc(s.docsDir)}"></label>` : ''}
      ${s.access !== 'read' ? `<label class="field">さらに絞る場所 writes（1行に1つ）<textarea id="b-writes" rows="2">${esc(s.writes.join('\n'))}</textarea></label>` : ''}
      ${s.web === 'domains' ? `<label class="field">取得してよいドメイン（1行に1つ）<textarea id="b-domains" rows="2">${esc(s.domains.join('\n'))}</textarea></label>` : ''}
    </div>` : ''}
    ${sdkPane(s)}
    <details class="preview"><summary>Claude に届く指示を見る</summary><pre id="delivered">${esc(delivered(s))}</pre></details>
    <button type="button" class="btn" id="del-sel">このブロックを消す</button>`;
}

function pipePane(): string {
  const m = model();
  return `<div class="bhead"><svg class="mini" viewBox="-2 -2 136 60"><path class="sh ink" d="${shapePath('terminal', 132, 56).outer}"/></svg>
      <div class="t"><input id="p-label" value="${esc(m.label)}" aria-label="パイプの表示名"><input id="p-desc" value="${esc(m.description)}" placeholder="何をするパイプか（1文）" aria-label="説明"></div></div>
    <div class="row2"><label class="field">依頼メモ<select id="p-input">${opt([['required', '必須'], ['optional', '任意'], ['none', '使わない']], m.input)}</select></label>
      <label class="field">段を流す回数の上限<input type="number" id="p-steps" min="1" value="${m.maxSteps}"></label></div>
    <p class="note">ブロックを押すと、そのブロックで Claude に頼むこと（1回分の依頼）を組み立てられます。形でブロックの役割を見分けます：長方形は調べる、二重枠は任せる、波の紙は文書と図、両端に線はテスト、角を落とした形はコード、六角形は確かめる、ひし形は仕分け、平行四辺形は外を見る。</p>`;
}

function badge(): void {
  const { errors } = validatePipe(model());
  $('badge').textContent = errors.length ? String(errors.length) : 'OK';
  $('badge').className = errors.length ? 'badge' : 'badge ok';
}

function renderPane(): void {
  document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
  badge();
  const m = model(), pane = $('pane');
  // 作り直しても、手で開いた折りたたみとスクロールの位置はそのままにする（同じ見出しのものを開き直す）
  const opened = new Set([...pane.querySelectorAll('details[open] > summary')].map((x) => x.textContent ?? ''));
  const top = pane.scrollTop, same = pane.dataset.sel === selKey();
  if (st.tab === 'block') {
    pane.innerHTML = blockPane();
    if (same) pane.querySelectorAll('details').forEach((d) => { if (opened.has(d.querySelector('summary')?.textContent ?? '')) d.open = true; });
    // 費用の目安の入れ物（段・パイプの選びが変わっても、どの表示でも末尾に残す）
    pane.insertAdjacentHTML('beforeend', '<div id="cost-slot"></div>');
    refreshEstimate();
  } else if (st.tab === 'check') {
    const { errors } = validatePipe(m);
    pane.innerHTML = `<ul class="result">${errors.length ? errors.map((e) => `<li>${esc(e)}</li>`).join('') : `<li class="ok">パイプ「${esc(m.name)}」: 問題ありません</li>`}</ul>
      <p class="note">pipe-in-gen check と同じ決まりに、作業台で起きやすいこと（つなぎ忘れ・並列の枠の出口）を足しています。誤りがあっても保存はできますが、pipe-in で流す前に直してください。</p>`;
  } else if (st.tab === 'history') {
    pane.innerHTML = historyPane();
  } else {
    const files = pipeFiles(m);
    pane.innerHTML = `<p class="note">保存すると pipes/${esc(st.folder)}/ に、次のファイルを書きます（README.md は無いときだけ作ります）。</p>
      ${Object.entries(files).map(([rel, text]) => `<div class="file"><h3>${esc(rel)}</h3><pre>${esc(text)}</pre></div>`).join('')}`;
  }
  pane.dataset.sel = selKey();
  if (same) pane.scrollTop = top;
}
function historyPane(): string {
  const ops = hist.entries.map((e, i) => ({ e, i })).reverse().map(({ e, i }) =>
    `<li><button type="button" class="hrow${i === hist.at ? ' cur' : ''}${i > hist.at ? ' later' : ''}" data-hist="${i}"${i === hist.at ? ' aria-current="step"' : ''}>${esc(e.label)}</button></li>`).join('');
  const vers = st.versions.map((v) =>
    `<li><button type="button" class="hrow" data-ver="${esc(v.id)}">${esc(when(v.savedAt))}${v.draft ? '<span class="chip warn">下書き（保存していない）</span>' : ''}${v.external ? '<span class="chip">外で書き換わる前</span>' : ''}</button></li>`).join('');
  return `<div class="box"><h3>操作（新しい順）</h3>
      <p class="note">押すと、その時点の形に戻ります。戻したあとでも Ctrl+Y で先へ進めます。Ctrl+Z で1手戻ります。</p>
      <ol class="hist">${ops}</ol></div>
    <div class="box"><h3>保存した版</h3>
      <p class="note">保存のたびに残します（新しい方から ${VERSION_LIMIT} 版まで）。押すと読み込み、保存を押すまでファイルは書きません。</p>
      ${vers ? `<ul class="hist">${vers}</ul>` : '<p class="note">まだありません</p>'}</div>`;
}
const selKey = (): string => `${st.tab}:${st.sel.type}:${'id' in st.sel ? st.sel.id : ''}`;

function render(): void { renderWorld(); renderPane(); }

// ---- 入力 -----------------------------------------------------------------

const lines = (t: string): string[] => t.split('\n').map((x) => x.trim()).filter(Boolean);
$('pane').addEventListener('input', (ev) => {
  const t = ev.target as HTMLInputElement, m = model(), s = current();
  const v: string | boolean = t.type === 'checkbox' ? t.checked : t.value;
  const sv = String(v);
  let full = false;
  if (st.sel.type === 'frame' && t.id === 'fr-name') { frameById(st.sel.id)!.name = sv.trim() || 'group'; changed('枠の名前を変えた', `${selKey()}:fr-name`); renderWorld(); badge(); return; }
  if (t.id === 'p-label') m.label = sv;
  else if (t.id === 'p-desc') m.description = sv;
  else if (t.id === 'p-input') { m.input = sv as PipeModel['input']; full = true; }
  else if (t.id === 'p-steps') m.maxSteps = parseInt(sv, 10) || 1;
  else if (s) {
    if (t.dataset.agent !== undefined) {
      const a = s.agents[+t.dataset.agent]!, f = t.dataset.f!;
      if (f === 'tools') a.tools = sv.split(',').map((x) => x.trim()).filter(Boolean);
      else (a as unknown as Record<string, string>)[f] = sv;
    } else if (t.dataset.mcps !== undefined) {
      const srv = s.mcpServers[+t.dataset.mcps]!, f = t.dataset.f!;
      if (f === 'args') srv.args = sv.split(/\s+/).filter(Boolean);
      else if (f === 'type') { srv.type = sv as typeof srv.type; full = true; }
      else (srv as unknown as Record<string, string>)[f] = sv;
    } else if (t.dataset.rkey !== undefined) s.routes[+t.dataset.rkey]!.key = sv.trim();
    else switch (t.id) {
      case 'b-label': s.label = sv; break;
      case 'b-name': s.name = sv.trim(); break;
      case 'b-kind': setKind(s, sv as BlockKind); if (sv === 'verify') setCheck(s, true); full = true; break;
      case 'b-prompt': s.prompt = sv; break;
      case 'b-model': s.model = sv; break;
      case 'b-access': setAccess(s, sv as StageModel['access']); full = true; break;
      case 'b-bash': s.bash = v === true; full = true; break;
      case 'b-web': s.web = sv as StageModel['web']; full = true; break;
      case 'b-turns': s.maxTurns = parseInt(sv, 10) || 100; break;
      case 'b-output': s.output = sv.trim(); break;
      case 'b-check': setCheck(s, v === true); full = true; break;
      case 'b-verdict': s.check.verdict = v === true; full = true; break;
      case 'b-review': s.review = v === true; full = true; break;
      case 'b-onfail': s.onFail = sv || null; break;
      case 'b-retries': s.check.maxRetries = parseInt(sv, 10); break;
      case 'b-command': s.check.command = sv.trim(); break;
      case 'b-docs': s.docsDir = sv.trim(); break;
      case 'b-writes': s.writes = lines(sv); break;
      case 'b-domains': s.domains = lines(sv); break;
      case 'b-mcp': s.mcp = lines(sv); break;
      case 'b-perm': s.permissionMode = sv; break;
      case 'b-think': s.thinking = sv ? parseInt(sv, 10) : null; break;
      case 'b-fallback': s.fallbackModel = sv; break;
      case 'b-budget': s.maxBudget = sv === '' ? null : Number(sv); break;
      case 'b-sysappend': s.systemAppend = sv; break;
      case 'b-adddirs': s.addDirs = lines(sv); break;
      default: return;
    }
  } else return;
  // 文字を打つ欄は、同じ欄に続けて打った分を1手にまとめる（選ぶ・入り切りは1回ずつ1手）
  const typing = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox');
  const field = t.id || `${t.dataset.agent ?? t.dataset.mcps ?? t.dataset.rkey ?? ''}:${t.dataset.f ?? ''}`;
  changed(s ? `「${s.label}」を書き換えた` : 'パイプの設定を書き換えた', typing ? `${selKey()}:${field}` : undefined);
  renderWorld();
  if (full) renderPane();
  else {
    badge();
    const pre = document.getElementById('delivered');
    if (pre && s) pre.textContent = delivered(s);
  }
});
// 「費用の目安」の節を開け閉めしたら覚える（toggle は泡立たないので、取り込みの段で受ける）
$('pane').addEventListener('toggle', (ev) => {
  const t = ev.target as HTMLDetailsElement;
  if (t.id === 'cost-estimate') st.costOpen = t.open;
}, true);
$('pane').addEventListener('change', (ev) => {
  const t = ev.target as HTMLElement;
  if (t.matches('select, input[type=checkbox]')) t.dispatchEvent(new Event('input', { bubbles: true }));
});
$('pane').addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLInputElement, s = current();
  if (t.id === 'b-ref' && ev.key === 'Enter' && t.value.trim() && s) {
    s.refs.push(t.value.trim());
    changed(`「${s.label}」に渡すファイルを足した`);
    renderPane();
    document.getElementById('b-ref')?.focus();
  }
});
$('pane').addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('button');
  if (!t) return;
  if (t.dataset.hist !== undefined) { restore(jump(hist, +t.dataset.hist)); return; }
  if (t.dataset.ver !== undefined) { vscode.postMessage({ type: 'loadVersion', id: t.dataset.ver }); return; }
  const s = current();
  if (t.dataset.unref !== undefined && s) s.refs.splice(+t.dataset.unref, 1);
  else if (t.dataset.rdel !== undefined && s) s.routes.splice(+t.dataset.rdel, 1);
  else if (t.dataset.agentdel !== undefined && s) s.agents.splice(+t.dataset.agentdel, 1);
  else if (t.dataset.mcpsdel !== undefined && s) s.mcpServers.splice(+t.dataset.mcpsdel, 1);
  else if (t.id === 'agent-add' && s) s.agents.push({ name: `helper-${s.agents.length + 1}`, description: '', prompt: '', tools: ['Read', 'Grep', 'Glob'], model: '' });
  else if (t.id === 'mcps-add' && s) s.mcpServers.push({ name: `server${s.mcpServers.length + 1}`, type: 'stdio', command: '', args: [], url: '' });
  else if (t.id === 'del-sel') { deleteSelection(); return; }
  else return;
  changed(`「${s?.label ?? ''}」の設定を変えた`);
  render();
});
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab as typeof st.tab; renderPane(); }));

// ---- 面の操作：選ぶ・動かす・囲む・差す・見る範囲 ---------------------------------------

const area = $('area');
const toWorld = (cx: number, cy: number): Point => {
  const r = area.getBoundingClientRect();
  return { x: (cx - r.left - st.view.x) / st.view.z, y: (cy - r.top - st.view.y) / st.view.z };
};
const snap = (v: number): number => Math.round(v / 10) * 10;
type Act =
  // 俯瞰：動かせば図が動き、動かさずに離せば、押した駅か帯へ（D0110）
  | { type: 'look'; sx: number; sy: number; vx: number; vy: number; moved: boolean; id: string | null; band: string | null }
  | { type: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { type: 'move'; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; before: Map<string, string>; loose: boolean }
  | { type: 'many'; sx: number; sy: number; items: { o: { x: number; y: number }; x: number; y: number }[]; moved: boolean; before: Map<string, string> }
  | { type: 'frame'; f: FrameModel; sx: number; sy: number; ox: number; oy: number; kids: { s: StageModel; x: number; y: number }[]; before: Map<string, string>; moved: boolean }
  | { type: 'resize'; f: FrameModel; sx: number; sy: number; ow: number; oh: number; before: Map<string, string>; moved: boolean }
  | { type: 'box'; a: Point; b: Point }
  | { type: 'link'; from: string; a: Point }
  | { type: 'replug'; wire: Wire; a: Point };
let act: Act | null = null;

// 段がどの並列の枠に入っているか。動かして枠に入った・出たときは、知らせる（中心が枠に入ると並列の段になるため）
const groupsNow = (): Map<string, string> => new Map(model().stages.map((s) => [s.id, frameOf(model(), s)?.name ?? '']));
function tellGroups(before: Map<string, string>): void {
  const said: string[] = [];
  for (const s of model().stages) {
    const was = before.get(s.id) ?? '', now = frameOf(model(), s)?.name ?? '';
    if (was !== now) said.push(now ? `「${s.label}」が並列の枠「${now}」に入りました` : `「${s.label}」が並列の枠から出ました`);
  }
  if (said.length) toast(said.join('／'));
}
/**
 * 動かしたあと：枠に入った・出た段があるときと、枠の中で左右を入れ替えたときだけ、順番を決め直す。
 * ほかは、どこへ動かしても順番（番号・pipe.toml の並び）は変わらない（D0109）。
 */
function settleMoved(before: Map<string, string>): void {
  const m = model();
  const swapped = m.frames.some((f) => membersOf(m, f).some((s, i, all) => i > 0 && all[i - 1]!.x > s.x));
  if (swapped || [...groupsNow()].some(([id, name]) => before.get(id) !== name)) settleOrder(model(), { sortFrames: true });
}

/** 選んでいるものをまとめて動かす準備（枠を選んでいれば、中の段も一緒に動かす） */
function manyAct(sx: number, sy: number): Act {
  const m = model(), objs = new Set<{ x: number; y: number }>();
  for (const id of st.picked) {
    const s = stageById(id), f = frameById(id);
    if (s) objs.add(s);
    if (f) { objs.add(f); membersOf(m, f).forEach((k) => objs.add(k)); }
  }
  return { type: 'many', sx, sy, items: [...objs].map((o) => ({ o, x: o.x, y: o.y })), moved: false, before: groupsNow() };
}

/** 間に挟む先として、点の近くの「次の段」のケーブルを目立たせる（無ければ消す） */
function hoverDrop(p: Point | null): void {
  const i = p ? nearestWire(wires, p, 16 / st.view.z) : -1;
  const key = i >= 0 ? wireKey(wires[i]!) : null;
  if (key !== st.dropWire) { st.dropWire = key; drawWires(); }
}
const dropTarget = (): Wire | null => (st.dropWire ? wires.find((w) => wireKey(w) === st.dropWire) ?? null : null);

/** ケーブルに落とした段を間に挟む（挟めなければ理由を出す）。挟めたら true */
function dropInto(id: string): boolean {
  const w = dropTarget();
  st.dropWire = null;
  if (!w) return false;
  const r = insertBetween(model(), w, id);
  toast(r.message || '挟めませんでした');
  return r.changed;
}

/** 新しいケーブルの始点：下の縁の真ん中。もうケーブルが出ているときは、右へよけたプラグの所（STYLE の .wired .port と同じ幅） */
function plugStart(id: string): Point {
  const r = blockRect(model(), id), s = stageById(id), side = isWired(id) ? 70 : 0;
  const slope = s && blockShape(s.kind) === 'diamond' ? (side / (r.w / 2)) * (r.h / 2) : 0;
  return { x: r.x + r.w / 2 + side, y: r.y + r.h - slope };
}

area.addEventListener('pointerdown', (ev) => {
  if (!st.m || menuEl) return;
  // 中ボタンは、どこを押しても図を動かす
  if (ev.button === 1) {
    ev.preventDefault();
    act = { type: 'pan', sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y };
    area.setPointerCapture(ev.pointerId);
    return;
  }
  if (ev.button !== 0) return;
  // 文字を選ぶ・ブラウザのドラッグが始まると pointercancel になり、離した操作が届かなくなるので止める
  ev.preventDefault();
  // 止めるとフォーカスが右の欄の入力に残り、Delete が入力に取られるので外す
  (document.activeElement as HTMLElement | null)?.blur();
  const target = ev.target as HTMLElement;
  if (isFar()) {
    act = { type: 'look', sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y, moved: false, ...farTarget(target) };
    area.setPointerCapture(ev.pointerId);
    return;
  }
  const port = target.closest<HTMLElement>('[data-port]'), hit = target.closest<SVGPathElement>('.wire-hit');
  const plug = target.closest<SVGGElement>('[data-plug]');
  const node = target.closest<HTMLElement>('.node'), frame = target.closest<HTMLElement>('.frame');
  const w = toWorld(ev.clientX, ev.clientY), m = model();
  if (plug) {
    // 差さっているプラグを掴んで抜く。ケーブルは元の側から手元までついてくる
    const wire = wires[+plug.dataset.plug!]!;
    act = { type: 'replug', wire, a: wire.points[0]! };
    st.lifted = wireKey(wire);
    drawWires();
    startRope(act.a, w);
  } else if (port) {
    act = { type: 'link', from: port.dataset.port!, a: plugStart(port.dataset.port!) };
    startRope(act.a, w);
  } else if (hit) {
    selectOne({ type: 'edge', wire: wires[+hit.dataset.edge!]! });
    st.tab = 'block';
    render();
    return;
  } else if (node || (frame && target.dataset.drag)) {
    const id = (node ?? frame)!.dataset.id!;
    if (ev.shiftKey && !isTerm(id)) {
      // Shift+クリック：選んでいるものに足す・外す
      const now = picks();
      st.picked = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
      st.sel = st.picked.length === 1 ? (stageById(st.picked[0]!) ? { type: 'stage', id: st.picked[0]! } : { type: 'frame', id: st.picked[0]! }) : { type: 'pipe' };
      render();
      return;
    }
    if (st.picked.length > 1 && st.picked.includes(id)) {
      act = manyAct(w.x, w.y);
    } else if (node) {
      const o = id === 'start' ? m.start : id === END ? m.end : stageById(id)!;
      if (!isTerm(id)) selectOne({ type: 'stage', id });
      act = { type: 'move', id, sx: w.x, sy: w.y, ox: o.x, oy: o.y, moved: false, before: groupsNow(), loose: !isTerm(id) && isLoose(m, id) };
    } else {
      const f = frameById(id)!;
      selectOne({ type: 'frame', id: f.id });
      act = target.dataset.drag === 'resize'
        ? { type: 'resize', f, sx: w.x, sy: w.y, ow: f.w, oh: f.h, before: groupsNow(), moved: false }
        : { type: 'frame', f, sx: w.x, sy: w.y, ox: f.x, oy: f.y, kids: membersOf(m, f).map((s) => ({ s, x: s.x, y: s.y })), before: groupsNow(), moved: false };
    }
    render();
  } else if (ev.shiftKey) {
    // Shift+ドラッグ：囲んで選ぶ
    act = { type: 'box', a: w, b: w };
  } else {
    selectOne({ type: 'pipe' });
    act = { type: 'pan', sx: ev.clientX, sy: ev.clientY, vx: st.view.x, vy: st.view.y };
    renderWorld();
    renderPane();
  }
  area.setPointerCapture(ev.pointerId);
});
area.addEventListener('pointermove', (ev) => {
  if (!act || !st.m) return;
  const w = toWorld(ev.clientX, ev.clientY), m = model();
  if (act.type === 'look' && !act.moved) {
    if (Math.hypot(ev.clientX - act.sx, ev.clientY - act.sy) <= 4) return;
    act.moved = true;
  }
  if (act.type === 'pan' || act.type === 'look') { st.view.x = act.vx + ev.clientX - act.sx; st.view.y = act.vy + ev.clientY - act.sy; st.viewMoved = true; applyView(); }
  else if (act.type === 'move') {
    const o = act.id === 'start' ? m.start : act.id === END ? m.end : stageById(act.id)!;
    o.x = snap(act.ox + w.x - act.sx);
    o.y = snap(act.oy + w.y - act.sy);
    act.moved = true;
    const el = document.querySelector<HTMLElement>(`.node[data-id="${CSS.escape(act.id)}"]`);
    if (el) { el.style.left = `${o.x}px`; el.style.top = `${o.y}px`; }
    drawWires();
    // つながっていない段は、ケーブルの上に落とすと間に挟める
    if (act.loose) hoverDrop(w);
  } else if (act.type === 'many') {
    const dx = snap(w.x - act.sx), dy = snap(w.y - act.sy);
    act.items.forEach((it) => { it.o.x = it.x + dx; it.o.y = it.y + dy; });
    act.moved = true;
    renderWorld();
  } else if (act.type === 'frame') {
    const dx = snap(w.x - act.sx), dy = snap(w.y - act.sy);
    act.f.x = act.ox + dx;
    act.f.y = act.oy + dy;
    act.kids.forEach((k) => { k.s.x = k.x + dx; k.s.y = k.y + dy; });
    act.moved = true;
    renderWorld();
  } else if (act.type === 'resize') {
    act.f.w = Math.max(240, snap(act.ow + w.x - act.sx));
    act.f.h = Math.max(110, snap(act.oh + w.y - act.sy));
    act.moved = true;
    renderWorld();
  } else if (act.type === 'box') {
    act.b = w;
    drawBox(act.a, act.b);
  } else if (act.type === 'link' || act.type === 'replug') {
    moveRope(w);
    // 差す先（ブロックの上か、そのコンセントの上）を目立たせる
    document.querySelectorAll('.node.drop, .frame.drop').forEach((n) => n.classList.remove('drop'));
    const id = dropAt(w), from = act.type === 'link' ? act.from : null;
    if (id && id !== from) document.querySelector(`#world > [data-id="${CSS.escape(id)}"]`)?.classList.add('drop');
  }
});
area.addEventListener('pointerup', (ev) => {
  if (!act) return;
  const a = act;
  act = null;
  if (a.type === 'look') { if (!a.moved) tapFar(a.id, a.band); return; }
  if (a.type === 'link') {
    const to = dropAt(toWorld(ev.clientX, ev.clientY));
    stopRope();
    if (!to) toast('差すのをやめました（ブロックかコンセントの上で離すと差さります）');
    else if (link(a.from, to)) st.snapped = { from: a.from, to };
    render();
    st.snapped = null;
    return;
  }
  if (a.type === 'replug') {
    // ブロックかコンセントの上で離せば差し直し、何もない所なら抜いたまま
    const to = dropAt(toWorld(ev.clientX, ev.clientY));
    stopRope();
    const wire = a.wire, m = model();
    const r = to ? replug(m, wire, to) : unplug(m, wire);
    if (r.changed) {
      if (st.sel.type === 'edge') st.sel = { type: 'pipe' };
      if (r.to) st.snapped = { from: wire.owner ?? wire.from, to: r.to };
      changed(r.message || 'ケーブルを差し直した');
    } else if (to === wire.to) st.snapped = { from: wire.owner ?? wire.from, to: wire.to };
    if (r.message) toast(r.message);
    st.lifted = null;
    render();
    st.snapped = null;
    return;
  }
  if (a.type === 'box') {
    document.getElementById('box')?.remove();
    const ids = itemsInRect(model(), { x: a.a.x, y: a.a.y, w: a.b.x - a.a.x, h: a.b.y - a.a.y });
    st.picked = ids;
    st.sel = ids.length === 1 ? (stageById(ids[0]!) ? { type: 'stage', id: ids[0]! } : { type: 'frame', id: ids[0]! }) : { type: 'pipe' };
    if (ids.length) toast(`${ids.length} 個を選びました`);
    render();
    return;
  }
  if (a.type === 'move' && a.moved) {
    const label = stageById(a.id)?.label ?? (a.id === END ? '終わり' : '始まり');
    if (a.loose && dropInto(a.id)) changed(`「${label}」を間に挟んだ`);
    else { settleMoved(a.before); changed(`「${label}」を動かした`); }
    render();
    tellGroups(a.before);
    return;
  }
  if (a.type === 'many' && a.moved) { settleMoved(a.before); changed(`${st.picked.length} 個を動かした`); render(); tellGroups(a.before); return; }
  if ((a.type === 'frame' || a.type === 'resize') && a.moved) {
    settleMoved(a.before);
    changed(a.type === 'frame' ? `並列の枠「${a.f.name}」を動かした` : `並列の枠「${a.f.name}」の大きさを変えた`);
    render();
    tellGroups(a.before);
    return;
  }
  renderPane();
});
// ブラウザが操作を取り上げたとき（pointercancel）は、引きかけのケーブルなどを残さずに描き直す
area.addEventListener('pointercancel', () => {
  if (!act) return;
  act = null;
  stopRope();
  st.lifted = null;
  st.dropWire = null;
  document.getElementById('box')?.remove();
  render();
});
area.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  if (ev.ctrlKey || ev.metaKey) {
    const r = area.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const z = Math.min(2, Math.max(0.3, st.view.z * Math.exp(-ev.deltaY * 0.0022)));
    st.view.x = mx - ((mx - st.view.x) * z) / st.view.z;
    st.view.y = my - ((my - st.view.y) * z) / st.view.z;
    st.view.z = z;
  } else { st.view.x -= ev.deltaX; st.view.y -= ev.deltaY; }
  st.viewMoved = true;
  applyView();
}, { passive: false });
// 面の大きさが変わったら（読み込み直後にパネルの幅が決まったときも）、見る範囲を自分で動かしていなければ、開いたときの見せ方に直す
new ResizeObserver(() => { if (st.m && !st.viewMoved) show(); }).observe(area);
area.addEventListener('keydown', (ev) => {
  if (isFar() && st.m && (ev.key === 'Enter' || ev.key === ' ')) {
    const { id, band } = farTarget(ev.target as Element);
    if (id === null && band === null) return;
    ev.preventDefault();
    tapFar(id, band, id !== null && picks().includes(id));
    return;
  }
  const node = (ev.target as HTMLElement).closest<HTMLElement>('.node');
  if (node && (ev.key === 'Enter' || ev.key === ' ') && !isTerm(node.dataset.id!)) {
    ev.preventDefault();
    selectOne({ type: 'stage', id: node.dataset.id! });
    render();
  }
});

/** 囲んでいる四角（world の中に置き、位置と大きさは CSSOM で入れる） */
function drawBox(a: Point, b: Point): void {
  let el = document.getElementById('box');
  if (!el) {
    el = document.createElement('div');
    el.id = 'box';
    el.className = 'marquee';
    $('world').appendChild(el);
  }
  Object.assign(el.style, { left: `${Math.min(a.x, b.x)}px`, top: `${Math.min(a.y, b.y)}px`, width: `${Math.abs(b.x - a.x)}px`, height: `${Math.abs(b.y - a.y)}px` });
}

/**
 * プラグを差して、新しくつなぐ。差さったら true。
 * つなぎかた（下にある段なら次の段か分岐、上にある段なら差し戻し、自分ならやり直し）と、断る理由は domain の plugIn が決める（D0109）。
 */
function link(from: string, to: string): boolean {
  const r = plugIn(model(), from, to);
  if (r.message) toast(r.message);
  if (!r.changed) return false;
  changed(`ケーブルを差した（${r.message}）`);
  return true;
}

/** 選んでいるもの（ids を渡せばそれ）を消す。ケーブルを選んでいれば抜く */
function deleteSelection(ids = picks()): void {
  const m = model();
  if (!ids.length && st.sel.type === 'edge') {
    const r = unplug(m, st.sel.wire);
    if (r.message) toast(r.message);
    if (!r.changed) return;
    st.sel = { type: 'pipe' };
    changed(r.message || 'ケーブルを抜いた');
    render();
    return;
  }
  if (!ids.length) return;
  const one = ids.length === 1 ? stageById(ids[0]!)?.label ?? (frameById(ids[0]!) ? `並列の枠「${frameById(ids[0]!)!.name}」` : '') : '';
  const r = deleteItems(m, ids);
  if (!r.stages && !r.frames) return;
  const said = one ? `「${one}」を消しました` : `${r.stages + r.frames} 個を消しました`;
  toast(r.frames && !r.stages ? `${said}（枠の中の段は残っています）` : said);
  selectOne({ type: 'pipe' });
  changed(said.replace('しました', 'した'));
  render();
}

// ---- 棚：形のブロックをドラッグして置く（押すだけでも置ける） ----------------------

const shelf = $('shelf');
[...BLOCK_KINDS, 'frame' as const].forEach((k) => {
  const t = document.createElement('div');
  t.className = 'tile';
  t.tabIndex = 0;
  t.setAttribute('role', 'button');
  t.dataset.kind = k;
  t.title = k === 'frame' ? '同時に流す' : KIND_HINT[k];
  t.innerHTML = k === 'frame'
    ? '<svg viewBox="0 0 48 33"><rect class="par" x="2" y="2" width="44" height="29" rx="9" stroke-width="2.4"/><rect class="sh" x="9" y="11" width="13" height="11"/><rect class="sh" x="26" y="11" width="13" height="11"/></svg>並列の枠'
    : `${tokenSvg(k)}${KIND_LABEL[k]}`;
  shelf.appendChild(t);
});
/**
 * 棚から置く。exact でなければ（押した・Enter）、at の近くの空いた場所に置く。ドラッグで置いたときは離した場所に置く。
 * ケーブルの上に落としたとき（st.dropWire）は、その間に挟む。
 */
function addBlock(kind: BlockKind | 'frame', at: Point, exact: boolean): void {
  const m = model();
  const size = kind === 'frame' ? { w: 500, h: 120 } : blockSize(kind);
  const p = exact ? { x: snap(at.x - size.w / 2), y: snap(at.y - size.h / 2) } : freeSpot(m, size, at);
  if (kind === 'frame') {
    let n = m.frames.length + 1;
    while (m.frames.some((f) => f.name === `group${n}`)) n++;
    const f: FrameModel = { id: nid('f'), name: `group${n}`, x: p.x, y: p.y, w: size.w, h: size.h, next: null };
    m.frames.push(f);
    settleOrder(m);
    selectOne({ type: 'frame', id: f.id });
    st.dropWire = null;
    toast('並列の枠を置きました。段をこの中に動かすと、同時に流れます');
    changed(`並列の枠「${f.name}」を置いた`);
  } else {
    let n = m.stages.length + 1, name: string;
    do { name = `${kind}-${n++}`; } while (m.stages.some((s) => s.name === name));
    const s = newStage(nid('s'), kind, name);
    s.label = `新しい${KIND_LABEL[kind]}`;
    s.x = p.x;
    s.y = p.y;
    m.stages.push(s);
    settleOrder(m);
    selectOne({ type: 'stage', id: s.id });
    st.tab = 'block';
    if (dropInto(s.id)) changed(`「${s.label}」を間に挟んだ`);
    else {
      toast(`「${s.label}」を置きました。右の欄で頼むことを書き、下のプラグをほかのブロックに差してください`);
      changed(`「${s.label}」を置いた`);
    }
  }
  render();
  // 空きを探して見えている範囲の外に置いたときは、倍率を変えずに、置いたものが見える所まで動かす
  const id = picks()[0];
  // 引いて見ているときは、続きを組めるように 100% に寄る
  if (id) { st.view = isFar() ? centerView(blockRect(m, id), areaSize()) : reveal(st.view, blockRect(m, id), areaSize()); applyView(); }
}
const inArea = (cx: number, cy: number): boolean => {
  const r = area.getBoundingClientRect();
  return cx > r.left && cx < r.right && cy > r.top && cy < r.bottom;
};
let drag: { kind: BlockKind | 'frame'; el: HTMLElement; sx: number; sy: number; moved: boolean; ghost: HTMLElement | null } | null = null;
shelf.addEventListener('pointerdown', (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('.tile');
  if (!t || !st.m) return;
  ev.preventDefault();
  drag = { kind: t.dataset.kind as BlockKind | 'frame', el: t, sx: ev.clientX, sy: ev.clientY, moved: false, ghost: null };
  shelf.setPointerCapture(ev.pointerId);
});
shelf.addEventListener('pointercancel', () => {
  drag?.ghost?.remove();
  drag = null;
  hoverDrop(null);
});
shelf.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) > 5) {
    drag.moved = true;
    drag.ghost = drag.el.cloneNode(true) as HTMLElement;
    drag.ghost.classList.add('ghost');
    document.body.appendChild(drag.ghost);
  }
  if (drag.ghost) { drag.ghost.style.left = `${ev.clientX - 40}px`; drag.ghost.style.top = `${ev.clientY - 30}px`; }
  // 段を棚から引いてケーブルの上に来たら、間に挟めることを見せる（枠は挟めない）
  if (drag.moved && drag.kind !== 'frame') hoverDrop(!isFar() && inArea(ev.clientX, ev.clientY) ? toWorld(ev.clientX, ev.clientY) : null);
});
shelf.addEventListener('pointerup', (ev) => {
  if (!drag) return;
  drag.ghost?.remove();
  const r = area.getBoundingClientRect();
  if (!drag.moved) addBlock(drag.kind, toWorld(r.left + r.width / 2, r.top + r.height / 2), false);
  else if (inArea(ev.clientX, ev.clientY)) addBlock(drag.kind, toWorld(ev.clientX, ev.clientY), true);
  else hoverDrop(null);
  drag = null;
});
shelf.addEventListener('keydown', (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('.tile');
  if (t && (ev.key === 'Enter' || ev.key === ' ') && st.m) {
    ev.preventDefault();
    const r = area.getBoundingClientRect();
    addBlock(t.dataset.kind as BlockKind | 'frame', toWorld(r.left + r.width / 2, r.top + r.height / 2), false);
  }
});

// ---- 複製・コピー・貼り付け --------------------------------------------------------

/** ids を写して少しずらして貼り、貼ったものを選ぶ */
function duplicate(ids: string[]): void {
  if (!ids.length) return;
  const clip = copyItems(model(), ids);
  const added = pasteClip(model(), clip, pasteOffset(clip, 1), nid);
  pickAll(added);
  toast(`${added.length === 1 ? '1 個' : `${added.length} 個`}を複製しました`);
  changed(`${added.length} 個を複製した`);
  render();
}
function copySelection(): void {
  const ids = picks();
  if (!ids.length) return;
  st.clip = copyItems(model(), ids);
  st.pasted = 0;
  toast(`${ids.length} 個を写しました（Ctrl+V で貼れます）`);
}
/** 写したものを貼る。at を渡せば、写したものの左上をそこに合わせる。渡さなければ、貼るたびに少しずつずらす */
function paste(at?: Point): void {
  if (!st.clip) { toast('写したものがありません（Ctrl+C で写せます）'); return; }
  let offset: Point;
  if (at) {
    const xs = [...st.clip.stages.map((s) => s.x), ...st.clip.frames.map((f) => f.x)], ys = [...st.clip.stages.map((s) => s.y), ...st.clip.frames.map((f) => f.y)];
    offset = { x: at.x - Math.min(...xs), y: at.y - Math.min(...ys) };
  } else {
    st.pasted++;
    offset = pasteOffset(st.clip, st.pasted);
  }
  const added = pasteClip(model(), st.clip, offset, nid);
  pickAll(added);
  toast(`${added.length} 個を貼りました`);
  changed(`${added.length} 個を貼り付けた`);
  render();
}
/** ids をまとめて選ぶ（1つなら、それを右の欄に出す） */
function pickAll(ids: string[]): void {
  st.picked = ids;
  st.sel = ids.length === 1 ? (stageById(ids[0]!) ? { type: 'stage', id: ids[0]! } : { type: 'frame', id: ids[0]! }) : { type: 'pipe' };
}

// ---- 右クリックのメニュー --------------------------------------------------------

let menuEl: HTMLElement | null = null;
let menu: { items: MenuItem[]; path: MenuPath; target: MenuTarget; at: Point } | null = null;

/** 押したもの（ブロック・枠・何もないところ・複数選択）のメニューを、画面の (cx, cy) に出す */
function openMenu(target: MenuTarget, cx: number, cy: number, at: Point): void {
  const items = menuFor(model(), target, { hasClip: st.clip !== null, savedNames: st.savedNames });
  closeMenu();
  if (!items.length) return;
  menu = { items, path: [items.findIndex((i) => !i.sep)], target, at };
  menuEl = document.createElement('div');
  menuEl.className = 'menus';
  document.body.appendChild(menuEl);
  drawMenu({ x: cx, y: cy });
}
function closeMenu(): void {
  menuEl?.remove();
  menuEl = null;
  menu = null;
}
const menuItemsHtml = (items: MenuItem[], level: number, cur: MenuPath): string => items.map((it, i) => it.sep
  ? '<div class="msep" role="separator"></div>'
  : `<button type="button" class="mitem${cur[level] === i ? ' on' : ''}" role="menuitem" tabindex="-1" data-level="${level}" data-i="${i}"${it.disabled ? ` aria-disabled="true" title="${esc(it.disabled)}"` : ''}${it.children ? ' aria-haspopup="menu"' : ''}>
      <span>${esc(it.label)}</span>${it.children ? '<span class="msub" aria-hidden="true">▸</span>' : ''}${it.disabled ? `<small>${esc(it.disabled)}</small>` : ''}</button>`).join('');
/** メニュー（と開いているサブメニュー）を描き、面からはみ出さない所に置いて、今の項目にフォーカスを移す */
function drawMenu(at?: Point): void {
  if (!menu || !menuEl) return;
  const box = { w: window.innerWidth, h: window.innerHeight };
  const top = menuEl.querySelector<HTMLElement>('.menu.l0');
  const origin = at ?? (top ? { x: top.offsetLeft, y: top.offsetTop } : { x: 0, y: 0 });
  menuEl.innerHTML = `<div class="menu l0" role="menu">${menuItemsHtml(menu.items, 0, menu.path)}</div>`;
  const l0 = menuEl.querySelector<HTMLElement>('.menu.l0')!;
  const p0 = at ? placeMenu(origin, { w: l0.offsetWidth, h: l0.offsetHeight }, box) : origin;
  Object.assign(l0.style, { left: `${p0.x}px`, top: `${p0.y}px` });
  const parent = menu.items[menu.path[0]!];
  if (menu.path.length > 1 && parent?.children) {
    const sub = document.createElement('div');
    sub.className = 'menu l1';
    sub.setAttribute('role', 'menu');
    sub.innerHTML = menuItemsHtml(parent.children, 1, menu.path);
    menuEl.appendChild(sub);
    const row = l0.querySelector<HTMLElement>(`[data-i="${menu.path[0]}"]`)!;
    const r = row.getBoundingClientRect();
    // 右に出し、入らなければ左に出す
    let x = r.right;
    if (x + sub.offsetWidth > box.w) x = r.left - sub.offsetWidth;
    const p1 = placeMenu({ x: Math.max(0, x), y: r.top }, { w: sub.offsetWidth, h: sub.offsetHeight }, box);
    Object.assign(sub.style, { left: `${p1.x}px`, top: `${p1.y}px` });
  }
  menuEl.querySelector<HTMLElement>(`.menu.l${menu.path.length - 1} .mitem.on`)?.focus();
}
/** 選んでいるものから、メニューの対象を決める（キーボードで開くとき） */
function selectionTarget(): MenuTarget {
  if (st.picked.length > 1) return { type: 'multi', ids: [...st.picked] };
  if (st.sel.type === 'stage') return { type: 'stage', id: st.sel.id };
  if (st.sel.type === 'frame') return { type: 'frame', id: st.sel.id };
  const r = area.getBoundingClientRect();
  return { type: 'canvas', at: toWorld(r.left + r.width / 2, r.top + r.height / 2) };
}
function openMenuFromKeyboard(): void {
  if (!st.m) return;
  if (isFar()) { toast(LOOK_ONLY); return; }
  const target = selectionTarget(), a = area.getBoundingClientRect();
  let cx = a.left + a.width / 2, cy = a.top + a.height / 2;
  const id = target.type === 'stage' || target.type === 'frame' ? target.id : target.type === 'multi' ? target.ids[0]! : null;
  if (id) {
    const el = document.querySelector<HTMLElement>(`#world > [data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    if (el) { cx = el.left + el.width / 2; cy = el.top + el.height / 2; }
  }
  openMenu(target, cx, cy, target.type === 'canvas' ? target.at : toWorld(cx, cy));
}

area.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  if (!st.m || act) return;
  if (isFar()) { closeMenu(); toast(LOOK_ONLY); return; }
  const target = ev.target as HTMLElement;
  // ケーブル・プラグにはメニューを出さない（抜き差しはドラッグで）
  if (target.closest('.wire-hit, [data-plug], [data-port]')) { closeMenu(); return; }
  const node = target.closest<HTMLElement>('.node'), frame = target.closest<HTMLElement>('.frame');
  const at = toWorld(ev.clientX, ev.clientY);
  let t: MenuTarget;
  const id = node && !isTerm(node.dataset.id!) ? node.dataset.id! : !node && frame ? frame.dataset.id! : null;
  if (id && st.picked.length > 1 && st.picked.includes(id)) t = { type: 'multi', ids: [...st.picked] };
  else if (id && node) { selectOne({ type: 'stage', id }); render(); t = { type: 'stage', id }; }
  else if (id) { selectOne({ type: 'frame', id }); render(); t = { type: 'frame', id }; }
  else t = { type: 'canvas', at };
  openMenu(t, ev.clientX, ev.clientY, at);
});
// メニューの外を押したら閉じる（メニューの中の押下は、下の click で受ける）
document.addEventListener('pointerdown', (ev) => {
  if (menuEl && !menuEl.contains(ev.target as Node)) closeMenu();
}, true);
document.addEventListener('click', (ev) => {
  if (!menu || !menuEl) return;
  const b = (ev.target as HTMLElement).closest<HTMLElement>('.mitem');
  if (!b || !menuEl.contains(b)) return;
  const level = +b.dataset.level!, i = +b.dataset.i!;
  const path = level === 0 ? [i] : [menu.path[0]!, i];
  const it = level === 0 ? menu.items[i]! : menu.items[menu.path[0]!]!.children![i]!;
  if (it.disabled) return;
  if (it.children) { menu.path = [i, 0]; drawMenu(); return; }
  menu.path = path;
  runMenu(it.id);
});
document.addEventListener('pointerover', (ev) => {
  if (!menu || !menuEl) return;
  const b = (ev.target as HTMLElement).closest<HTMLElement>('.mitem');
  if (!b || !menuEl.contains(b)) return;
  const level = +b.dataset.level!, i = +b.dataset.i!;
  const next = level === 0 ? (menu.items[i]!.children && !menu.items[i]!.disabled ? [i, 0] : [i]) : [menu.path[0]!, i];
  if (next.join() !== menu.path.join()) { menu.path = next; drawMenu(); }
});

/** メニューの項目を実行する */
function runMenu(id: string): void {
  if (!menu) return;
  const { target, at } = menu;
  closeMenu();
  const m = model();
  const ids = target.type === 'multi' ? target.ids : target.type === 'stage' || target.type === 'frame' ? [target.id] : [];
  const s = target.type === 'stage' ? stageById(target.id) : undefined;
  if (id.startsWith('add:')) { addBlock(id.slice(4) as BlockKind, at, true); return; }
  if (id.startsWith('frame-in:')) {
    const r = putInFrame(m, ids, id.slice('frame-in:'.length));
    toast(r.message);
    if (r.changed) { changed(r.message.replace(/。.*$/, '')); render(); }
    return;
  }
  switch (id) {
    case 'rename':
    case 'show-prompt':
      if (!s) return;
      selectOne({ type: 'stage', id: s.id });
      st.tab = 'block';
      render();
      if (id === 'rename') { const el = document.getElementById('b-label') as HTMLInputElement | null; el?.focus(); el?.select(); }
      else { const d = document.querySelector<HTMLDetailsElement>('details.preview'); if (d) { d.open = true; d.scrollIntoView({ block: 'nearest' }); } }
      return;
    case 'open-prompt': if (s) vscode.postMessage({ type: 'openPrompt', name: s.name }); return;
    case 'duplicate': duplicate(ids); return;
    case 'review':
      if (!s) return;
      s.review = !s.review;
      changed(s.review ? `「${s.label}」に人の確認をつけた` : `「${s.label}」の人の確認を外した`);
      render();
      return;
    case 'frame-out': {
      if (!s) return;
      const r = takeOutOfFrame(m, s.id);
      toast(r.message);
      if (r.changed) { changed(r.message.replace('しました', 'した')); render(); }
      return;
    }
    case 'unplug-all':
      if (s && unplugAll(m, s.id)) { toast(`「${s.label}」のケーブルをすべて抜きました`); changed(`「${s.label}」のケーブルをすべて抜いた`); render(); }
      return;
    case 'delete': deleteSelection(ids); return;
    case 'rename-frame': {
      if (target.type !== 'frame') return;
      selectOne({ type: 'frame', id: target.id });
      st.tab = 'block';
      render();
      const el = document.getElementById('fr-name') as HTMLInputElement | null;
      el?.focus();
      el?.select();
      return;
    }
    case 'delete-frame': deleteSelection(ids); return;
    case 'delete-frame-all': {
      const f = target.type === 'frame' ? frameById(target.id) : undefined;
      if (f) deleteSelection([f.id, ...membersOf(m, f).map((x) => x.id)]);
      return;
    }
    case 'add-frame': addBlock('frame', at, true); return;
    case 'paste': paste(at); return;
    case 'arrange': arrange(); return;
    case 'fit': st.viewMoved = false; fit(); return;
  }
}

// ---- キーボード ---------------------------------------------------------------

const typingIn = (t: EventTarget | null): boolean => t instanceof HTMLElement && t.matches('input, textarea, select, [contenteditable="true"]');
document.addEventListener('keydown', (ev) => {
  // メニューを開いているあいだは、キーはメニューが受ける
  if (menu) {
    if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Escape', 'Tab'].includes(ev.key)) ev.preventDefault();
    if (ev.key === 'Tab') { closeMenu(); return; }
    const r = menuKey(menu.items, menu.path, ev.key);
    if (r.close) { closeMenu(); return; }
    menu.path = r.path;
    if (r.run) runMenu(r.run);
    else drawMenu();
    return;
  }
  const mod = ev.ctrlKey || ev.metaKey, key = ev.key.toLowerCase();
  if (mod && key === 's') { ev.preventDefault(); save(); return; }
  // 入力欄の中では、元に戻す・コピーなどはブラウザの元からの動きに任せる
  if (typingIn(ev.target) || !st.m) return;
  if ((ev.shiftKey && ev.key === 'F10') || ev.key === 'ContextMenu') { ev.preventDefault(); openMenuFromKeyboard(); return; }
  if (mod && key === 'z' && !ev.shiftKey) { ev.preventDefault(); restore(undo(hist)); return; }
  if (mod && (key === 'y' || (key === 'z' && ev.shiftKey))) { ev.preventDefault(); restore(redo(hist)); return; }
  if (mod && key === 'c') { ev.preventDefault(); copySelection(); return; }
  if (isFar() && ((mod && (key === 'v' || key === 'd')) || ev.key === 'Delete' || ev.key === 'Backspace')) { ev.preventDefault(); toast(LOOK_ONLY); return; }
  if (mod && key === 'v') { ev.preventDefault(); paste(); return; }
  if (mod && key === 'd') { ev.preventDefault(); duplicate(picks()); return; }
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelection(); return; }
  if (ev.key === 'Escape' && st.picked.length > 1) { selectOne({ type: 'pipe' }); render(); }
});

// ---- 上の帯 ---------------------------------------------------------------

const areaSize = (): { w: number; h: number } => { const a = area.getBoundingClientRect(); return { w: a.width, h: a.height }; };
/** 開いたとき・並べ直したときの見せ方：読める大きさで入るなら全体、入らないなら 100% で「始まり」から（D0109） */
function show(): void {
  const m = model();
  st.view = openView(boundsOf(m, wires), blockRect(m, 'start'), areaSize());
  applyView();
}
/** 全体を見る：入るまで縮める */
function fit(): void {
  st.view = fitView(boundsOf(model(), wires), areaSize());
  applyView();
}
function zoomBy(f: number): void {
  const a = area.getBoundingClientRect(), mx = a.width / 2, my = a.height / 2, z = Math.min(2, Math.max(0.3, st.view.z * f));
  st.view.x = mx - ((mx - st.view.x) * z) / st.view.z;
  st.view.y = my - ((my - st.view.y) * z) / st.view.z;
  st.view.z = z;
  st.viewMoved = true;
  applyView();
}
function arrange(): void {
  if (!st.m) return;
  autoLayout(model());
  changed('自動で並べた');
  render();
  st.viewMoved = false;
  show();
  toast('番号の順に、上から下へ並べ直しました');
}
function save(): void {
  if (!st.m) return;
  ($('save') as HTMLButtonElement).disabled = true;
  savingSnap = snapNow();
  vscode.postMessage({ type: 'save', model: st.m });
}
$('zoom-in').addEventListener('click', () => zoomBy(1.2));
$('zoom-out').addEventListener('click', () => zoomBy(1 / 1.2));
$('fit').addEventListener('click', () => { if (st.m) { st.viewMoved = true; fit(); } });
$('arrange').addEventListener('click', arrange);
$('save').addEventListener('click', save);

// ---- 拡張とのやり取り ------------------------------------------------------------

/** 保存した版の日時（パネルの中だけで使う表示の書式） */
function showExtBanner(s: BannerState): void {
  const el = $('ext-banner');
  el.innerHTML = renderExternalBanner(s);
  el.hidden = false;
}
function hideExtBanner(): void {
  const el = $('ext-banner');
  el.innerHTML = '';
  el.hidden = true;
}
const when = (t: number): string => new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
window.addEventListener('message', (ev: MessageEvent) => {
  const msg = ev.data as {
    type?: string; model?: PipeModel; written?: string[]; errors?: string[]; message?: string;
    savedNames?: string[]; dirty?: boolean; list?: VersionEntry[]; id?: string; folder?: string;
    cause?: 'auto' | 'chosen'; versions?: VersionEntry[] | null; diff?: DiffItem[]; reason?: string;
    today?: string; actualUsd?: number | null;
  };
  if (msg.type === 'runContext') {
    // 「流す」を押してよいかの事実。型・形が違えば使わない
    const next = readRunContext(ev.data);
    if (next !== null) {
      st.run.ctx = next;
      refreshRun();
    }
    return;
  }
  if (msg.type === 'load' && msg.model) {
    st.m = msg.model;
    st.folder = typeof msg.folder === 'string' ? msg.folder : '';
    selectOne({ type: 'pipe' });
    st.viewMoved = false;
    st.savedNames = msg.savedNames ?? [];
    hist = createHistory(snapNow(), msg.dirty ? '保存していない下書きを開いた' : '開いたとき');
    // 下書きを開き直したときは、保存したときの形が分からないので、保存するまで印を付けたままにする
    savedSnap = msg.dirty ? '' : snapNow();
    $('pipe-path').textContent = `pipes/${st.folder}/`;
    syncDirty();
    render();
    requestAnimationFrame(show);
    toast(msg.dirty ? '保存していない下書きを開きました。保存を押すとファイルに書きます' : PLUG_HINT);
  } else if (msg.type === 'saved') {
    savedSnap = savingSnap;
    hideExtBanner(); // 保存したら食い違いは終わり
    st.savedNames = msg.savedNames ?? st.savedNames;
    ($('save') as HTMLButtonElement).disabled = false;
    syncDirty();
    const n = msg.errors?.length ?? 0;
    toast(n ? `保存しました（検査で ${n} 件の誤りがあります。流す前に直してください）` : '保存しました。検査にも通っています');
  } else if (msg.type === 'failed') {
    ($('save') as HTMLButtonElement).disabled = false;
    toast(`保存できませんでした：${msg.message ?? ''}`);
  } else if (msg.type === 'versions' && Array.isArray(msg.list)) {
    st.versions = msg.list;
    if (st.tab === 'history') renderPane();
  } else if (msg.type === 'version' && msg.model && st.m) {
    const v = st.versions.find((x) => x.id === msg.id);
    st.m = { ...msg.model, name: st.m.name };
    selectOne({ type: 'pipe' });
    changed(`保存した版（${v ? when(v.savedAt) : msg.id}${v?.draft ? '・下書き' : v?.external ? '・外で書き換わる前' : ''}）を読み込んだ`);
    render();
    show();
    toast('保存した版を読み込みました。保存を押すまでファイルは書きません（Ctrl+Z で読み込む前に戻せます）');
  } else if (msg.type === 'externalReloaded' && msg.model && st.m) {
    // 外で書き換わった形に入れ替える。取り消しの履歴は新しく始め、位置（viewMoved）は触らない
    st.m = msg.model;
    st.savedNames = msg.savedNames ?? st.savedNames;
    selectOne({ type: 'pipe' });
    hist = createHistory(snapNow(), '外で書き換わったので読み直した');
    savedSnap = snapNow();
    if (Array.isArray(msg.versions)) st.versions = msg.versions;
    hideExtBanner();
    syncDirty();
    render();
    if (st.tab === 'history') renderPane();
    toast(msg.cause === 'chosen'
      ? '外の変更を読み込みました（自分の変更は履歴の「保存した版」に残しました）'
      : '外で書き換わったので読み直しました');
  } else if (msg.type === 'estimateContext' && typeof msg.today === 'string') {
    st.estimate = { today: msg.today, actualUsd: typeof msg.actualUsd === 'number' ? msg.actualUsd : null };
    refreshEstimate();
  } else if (msg.type === 'externalConflict' && Array.isArray(msg.diff)) {
    showExtBanner({ type: 'externalConflict', diff: msg.diff });
  } else if (msg.type === 'externalUnreadable' && typeof msg.reason === 'string') {
    showExtBanner({ type: 'externalUnreadable', reason: msg.reason });
  } else if (msg.type === 'externalKept') {
    hideExtBanner();
    st.savedNames = msg.savedNames ?? st.savedNames;
    toast('自分の変更を残しました。保存すると外の変更を上書きします');
  } else if (msg.type === 'externalResolved') {
    hideExtBanner();
  }
});
$('ext-banner').addEventListener('click', (ev) => {
  const choice = (ev.target as HTMLElement).closest<HTMLElement>('button[data-ext]')?.dataset.ext;
  if (choice === 'load' || choice === 'keep') vscode.postMessage({ type: 'externalChoice', choice });
});
refreshRun();
// 右の欄が図の下に回る狭い幅（STYLE の @media と同じ数）では、「流す」の節を畳んだ形で始める。読み込みのとき1回だけ
if (window.matchMedia('(max-width: 1000px)').matches) ($('run') as HTMLDetailsElement).open = false;
vscode.postMessage({ type: 'ready' });
