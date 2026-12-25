// 作業台のカードの中身（HTML の文字列、純粋）。番号・種類・名前と、注意が要る設定の札だけを出す（D0109）。
// 寄ったときだけ、頼む文の先頭・成果物の名前・差し口の名前を足す（D0110。ふだんは CSS で隠す）。
// 書ける範囲や SDK の設定は右の欄で見る。外から来た文字は escapeHtml を通す。
import { failKind } from '../domain/pipeCheck.ts';
import { KIND_LABEL, blockShape, blockSize, frameOf } from '../domain/pipeModel.ts';
import type { BlockKind, PipeModel, Point, StageModel } from '../domain/pipeModel.ts';
import { emptySockets } from '../domain/pipeWires.ts';
import type { Wire } from '../domain/pipeWires.ts';
import { INSET } from './blockShape.ts';
import { checkChip } from './checkHtml.ts';
import { escapeHtml as esc } from './escape.ts';

export const REVIEW_LABEL = '人の確認';

/** 出るケーブルが 1 本だけの段か（人の確認を、そのケーブルの上に出せる） */
const oneWayOut = (m: PipeModel, s: StageModel): boolean => s.routes.length === 0 && s.next !== null && !frameOf(m, s);

/** カードに入れる頼む文の長さ（2 行に入る字より、じゅうぶん長い） */
const ASK_CHARS = 160;
const NO_ASK = '頼む文がまだありません';
/** 頼む文の先頭：改行や続いた空白は 1 つの空白にして、続けて読めるようにする */
function askHtml(s: StageModel): string {
  const text = [...s.prompt.slice(0, ASK_CHARS * 4).replace(/\s+/g, ' ').trim()].slice(0, ASK_CHARS).join('');
  return text ? `<span class="ask">${esc(text)}</span>` : `<span class="ask none">${NO_ASK}</span>`;
}

/** icon はアイコンの SVG（決まった文字だけ） */
export function blockCardHtml(m: PipeModel, s: StageModel, n: number, icon: string): string {
  // 前の段へ戻す判定は、差し戻しのケーブルで見える。自分をやり直す判定にはケーブルが無い
  const again = s.check.on && failKind(m, s) === 'self', why = again ? checkChip(m, s)!.title : '';
  const chips = [
    s.web !== 'off' ? '<span class="chip warn" title="Web を使う段です">web</span>' : '',
    s.bash ? '<span class="chip warn" title="コマンド（Bash）を使う段です">bash</span>' : '',
    s.review && !oneWayOut(m, s) ? `<span class="chip review">${REVIEW_LABEL}</span>` : '',
  ].join('');
  return `<div class="body"><span class="ico k-${s.kind}">${icon}</span>
      <div class="head"><span class="no">${n}</span><span class="kd"${again ? ` title="${esc(why)}"` : ''}>${KIND_LABEL[s.kind]}${again ? '・やり直す' : ''}</span>${chips}<span class="out" title="成果物：${esc(s.output)}">${esc(s.output)}</span></div>
      <span class="lb" title="${esc(s.label)}">${esc(s.label)}</span>${askHtml(s)}</div>`;
}

/** 「人の確認」の札を出す、ケーブルの上の点。出さないケーブルなら null */
export function reviewMark(m: PipeModel, w: Wire): Point | null {
  if (w.kind !== 'next') return null;
  const s = m.stages.find((x) => x.id === w.from);
  if (!s || !s.review || !oneWayOut(m, s)) return null;
  const a = w.points[0]!, b = w.points[1]!;
  // ケーブルは下の縁から真下へ出る。そのすぐ下（近いときは、区間の真ん中）
  return { x: a.x, y: a.y + Math.min(26, Math.abs(b.y - a.y) / 2) };
}

// ---- 寄ったとき（D0110） ---------------------------------------------------------

/** 寄ったときの行の高さ（px。画面の上での大きさで、倍率によらない）。番号と名前は、ふだんの 100% と同じ */
export const NEAR = { head: 20, name: 24, ask: 17 };
/** 寄ったときの、カードの中の字を置く四角（ブロックの左上から。画面の px） */
export function nearBox(kind: BlockKind, z: number): { x: number; y: number; w: number; h: number } {
  const { w, h } = blockSize(kind), shape = blockShape(kind), [t, r, b, l] = INSET[shape];
  // 斜めの辺や波は、形といっしょに大きくなる。まっすぐな縁との間は、ふだんのまま
  const slant = shape === 'diamond' || shape === 'document', top = shape === 'diamond' ? t * z : t, low = slant ? b * z : b;
  const side = shape === 'hexagon' || shape === 'parallelogram' ? 20 : r;
  return { x: l * z, y: top, w: (w - l - side) * z, h: h * z - top - low };
}
/** 頼む文を出せる行の数（2 行まで） */
export const askLines = (kind: BlockKind, z: number): number => Math.min(2, Math.floor((nearBox(kind, z).h - NEAR.head - NEAR.name) / NEAR.ask));

/** 差し口の名前と、出す所（図の座標） */
export interface PortName { id: string; text: '入' | '次へ' | '戻す'; x: number; y: number; align: 'left' | 'right' }
export function portNames(m: PipeModel, wires: readonly Wire[]): PortName[] {
  const outer = (id: string): string => { const s = m.stages.find((x) => x.id === id); return (s && frameOf(m, s)?.id) ?? id; };
  const isBlock = (id: string): boolean => m.stages.some((s) => s.id === id) || m.frames.some((f) => f.id === id);
  const out: PortName[] = [];
  // 入口：コンセントがいくつ並んでいても、いちばん右のとなりに 1 つ
  const heads = [...wires.filter((w) => w.kind !== 'return').map((w) => ({ id: outer(w.to), ...w.points[w.points.length - 1]! })), ...emptySockets(m, wires)];
  const last = new Map<string, Point>();
  for (const h of heads) if (isBlock(h.id) && (last.get(h.id)?.x ?? -Infinity) < h.x) last.set(h.id, { x: h.x, y: h.y });
  for (const [id, p] of last) out.push({ id, text: '入', x: p.x + 18, y: p.y + 7, align: 'left' });
  for (const w of wires) {
    const p = w.points[0]!, q = w.points[1]!;
    if (w.kind === 'next') out.push({ id: outer(w.from), text: '次へ', x: p.x + 9, y: p.y + 9, align: 'left' });
    if (w.kind === 'return') out.push({ id: outer(w.from), text: '戻す', x: p.x + (q.x < p.x ? -8 : 8), y: p.y - 11, align: q.x < p.x ? 'right' : 'left' });
  }
  return out;
}
