// 俯瞰（引いたとき）の図（D0110）：段を路線図の駅にし、行き先ごとの帯を敷く。純粋な関数だけ。
// 位置はふだんの図（D0109）のまま。座標は「図の座標 × 倍率」の px で、字の大きさは倍率によらず同じにする。
import { END, frameOf, membersOf, orderStages } from './pipeModel.ts';
import type { BlockKind, PipeModel, Point, Rect, StageModel } from './pipeModel.ts';
import { blockRect } from './pipeWires.ts';
import type { Wire, WireKind } from './pipeWires.ts';

// ---- 行き先の帯に入る段 ------------------------------------------------------------

/** 分岐の行き先と、その行き先からだけたどれる段・枠（枠の中の段は、枠の id で数える） */
export interface Band { from: string; to: string; name: string; ids: string[] }

export function bandsOf(m: PipeModel): Band[] {
  const outer = (id: string): string => { const s = m.stages.find((x) => x.id === id); return (s && frameOf(m, s)?.id) ?? id; };
  interface Edge { from: string; to: string; route: string | null }
  const edges: Edge[] = [];
  for (const s of m.stages) {
    if (frameOf(m, s)) continue;
    if (s.routes.length) for (const r of s.routes) edges.push({ from: s.id, to: outer(r.to), route: r.key });
    else if (s.next) edges.push({ from: s.id, to: outer(s.next), route: null });
  }
  for (const f of m.frames) if (f.next) edges.push({ from: f.id, to: outer(f.next), route: null });
  const into = new Set(edges.map((e) => e.to));
  const roots = [...new Set(m.stages.map((s) => outer(s.id)))].filter((id) => !into.has(id));
  /** skip のつなぎを通らずに、starts からたどれる所 */
  const reach = (starts: string[], skip: Edge | null): Set<string> => {
    const seen = new Set<string>(), todo = [...starts];
    while (todo.length) {
      const id = todo.pop()!;
      if (seen.has(id) || id === END) continue;
      seen.add(id);
      for (const e of edges) if (e !== skip && e.from === id) todo.push(e.to);
    }
    return seen;
  };
  return edges.filter((e) => e.route !== null && e.to !== END).flatMap((e) => {
    const other = reach(roots, e), ids = [...reach([e.to], null)].filter((id) => !other.has(id));
    return ids.includes(e.to) ? [{ from: e.from, to: e.to, name: e.route!, ids }] : [];
  });
}

// ---- 名前の折り返し ----------------------------------------------------------------

/** 駅の名前の字の大きさと、行の高さ。倍率によらない */
export const NAME_SIZE = 15;
const LINE = 18;
/** 帯の名前の字の大きさ */
export const BAND_SIZE = 20;
/** 字の幅の目安（英数字は少し広めに見る。測らないので、はみ出さない側に倒す） */
const widthOf = (text: string, size = NAME_SIZE): number => [...text].reduce((n, c) => n + (c.charCodeAt(0) < 0x80 ? size * 0.64 : size), 0);
const cut = (chars: string[], width: number): string => {
  let n = chars.length;
  while (n > 1 && widthOf(chars.slice(0, n).join('')) + NAME_SIZE > width) n--;
  return `${chars.slice(0, n).join('')}…`;
};
/** 行の頭に来ない字 */
const NO_HEAD = /[ーッャュョァィゥェォっゃゅょ、。）」』・…)\]]/;
/** 文節の切れ目らしさ：助詞のあと ＞ ひらがなのあと・字の種類の変わり目 ＞ そのほか */
function breakScore(a: string, b: string): number {
  const hira = (c: string): boolean => /[ぁ-ん]/.test(c), kana = (c: string): boolean => /[ァ-ヶー]/.test(c), ascii = (c: string): boolean => c.charCodeAt(0) < 0x80;
  if (a === ' ' || a === '-' || a === '_') return 3;
  if (/[のをとにでがはへ・]/.test(a) && !hira(b)) return 3;
  if (hira(a) && !hira(b)) return 1;
  return kana(a) !== kana(b) || ascii(a) !== ascii(b) ? 1 : 0;
}
/** 名前を幅に収める。入れば 1 行、入らなければ 2 行まで、それでも足りなければ末尾を「…」にする */
export function wrapName(text: string, width: number, max: 1 | 2): string[] {
  if (widthOf(text) <= width) return [text];
  const chars = [...text];
  if (max === 1) return [cut(chars, width)];
  let best: { at: number; score: number; long: number } | null = null;
  for (let at = 1; at < chars.length; at++) {
    if (NO_HEAD.test(chars[at]!)) continue;
    const long = Math.max(widthOf(chars.slice(0, at).join('')), widthOf(chars.slice(at).join('')));
    if (long > width) continue;
    const score = breakScore(chars[at - 1]!, chars[at]!);
    if (!best || score > best.score || (score === best.score && long < best.long)) best = { at, score, long };
  }
  if (best) return [chars.slice(0, best.at).join('').trimEnd(), chars.slice(best.at).join('')];
  let at = 1;
  while (at < chars.length - 1 && widthOf(chars.slice(0, at + 1).join('')) <= width) at++;
  while (at > 1 && NO_HEAD.test(chars[at]!)) at--;
  return [chars.slice(0, at).join(''), cut(chars.slice(at), width)];
}

// ---- 図の形 ---------------------------------------------------------------------

export interface FarStation {
  id: string; kind: BlockKind; label: string; box: Rect;
  name: { lines: string[]; box: Rect; align: 'left' | 'center' | 'right' };
  /** 押せる所（ふだんのブロックの四角と、駅・名前） */
  hit: Rect;
  /** 「確認」の札 */
  review: Rect | null;
}
export interface FarFrame { id: string; name: string; box: Rect; tag: Rect }
/** rect は、ふだんの図の座標での四角（寄るときに使う） */
export interface FarBand extends Band { box: Rect; tag: Rect; rect: Rect }
export interface FarTerm { id: 'start' | 'end'; box: Rect }
export interface FarWire {
  kind: WireKind; points: Point[];
  /** 帯の無い行き先の名札（真ん中の点） */
  tag: { text: string; at: Point; w: number } | null;
}
export interface FarMap { stations: FarStation[]; frames: FarFrame[]; bands: FarBand[]; terms: FarTerm[]; wires: FarWire[]; /** 太さの割合（60% で 1） */ scale: number }

const right = (r: Rect): number => r.x + r.w;
const bottom = (r: Rect): number => r.y + r.h;
const midX = (r: Rect): number => r.x + r.w / 2;
const midY = (r: Rect): number => r.y + r.h / 2;
const union = (rs: readonly Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map(right)) - x, h: Math.max(...rs.map(bottom)) - y };
};
const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const crosses = (r: Rect, y0: number, y1: number): boolean => r.y < y1 && bottom(r) > y0;
/** 札の幅（13px の字） */
const tagWidth = (text: string): number => Math.round(widthOf(text, 13)) + 18;

export function farMap(m: PipeModel, wires: readonly Wire[], z: number): FarMap {
  // 60% で絵の大きさ（駅 46×32・線 8px）。それより引いたら、駅と線だけを少し小さくする（字は小さくしない）
  const k = clamp(z / 0.6, 0.68, 1), roomy = z >= 0.5, tight = z < 0.4, pad = roomy ? 12 : 8;
  const world = (id: string): Rect => { const r = blockRect(m, id); return { x: r.x * z, y: r.y * z, w: r.w * z, h: r.h * z }; };
  const outer = (id: string): string => { const s = m.stages.find((x) => x.id === id); return (s && frameOf(m, s)?.id) ?? id; };
  const sizeOf = (kind: BlockKind): { w: number; h: number } => (kind === 'branch' ? { w: 68 * k, h: 48 * k } : { w: 46 * k, h: 32 * k });
  const bands = bandsOf(m), backs = wires.filter((w) => w.kind === 'return');

  const isFork = (s: StageModel): boolean => s.kind === 'branch' || s.routes.length > 0;

  // 1) 枠の外の駅・枠・始まりと終わりの四角
  const box = new Map<string, Rect>();
  for (const s of m.stages) {
    if (frameOf(m, s)) continue;
    const c = world(s.id), { w, h } = sizeOf(s.kind);
    box.set(s.id, { x: midX(c) - w / 2, y: midY(c) - h / 2, w, h });
  }
  const terms = (['start', END] as const).map((id): FarTerm => {
    const c = world(id), w = Math.max(100 * k, 2 * NAME_SIZE + 38), h = 30 * Math.max(k, 0.8), r = { x: midX(c) - w / 2, y: midY(c) - h / 2, w, h };
    box.set(id, r);
    return { id, box: r };
  });

  // 2) 枠の中：駅の下に名前。枠は、名前が入るまで下へのばす
  const stations: FarStation[] = [], frames: FarFrame[] = [];
  const add = (s: StageModel, r: Rect, name: FarStation['name']): void => {
    const review = s.review ? reviewBox(s, r, name) : null;
    stations.push({ id: s.id, kind: s.kind, label: s.label, box: r, name, hit: union([world(s.id), r, name.box]), review });
  };
  /** 「確認」の札：出るケーブルの右で、名前より下。仕分けでは、右に帯の名前が来るので左 */
  const reviewBox = (s: StageModel, r: Rect, name: FarStation['name']): Rect => {
    const w = 42, h = 20, y = frameOf(m, s) ? r.y - 2 : Math.max(bottom(r) + 4, bottom(name.box) + 2);
    return { x: isFork(s) ? midX(r) - 10 * k - w : midX(r) + 10 * k, y, w, h };
  };
  for (const f of m.frames) {
    const fr = world(f.id), ms = membersOf(m, f), h = 32 * k;
    const lines: 1 | 2 = 6 + h + 3 + 2 * LINE + 6 <= fr.h + 14 ? 2 : 1;
    const drawn = ms.map((s) => {
      const c = world(s.id), near = ms.filter((o) => o !== s).map((o) => Math.abs(midX(world(o.id)) - midX(c)));
      const width = Math.min(...near, 2 * (midX(c) - fr.x), 2 * (right(fr) - midX(c))) - 8;
      const text = wrapName(s.label, Math.max(width, NAME_SIZE * 2), lines), tall = h + 3 + text.length * LINE;
      const r = { x: midX(c) - (46 * k) / 2, y: Math.max(fr.y + 6, midY(c) - tall / 2), w: 46 * k, h };
      const w = Math.max(...text.map((t) => widthOf(t)));
      return { s, r, name: { lines: text, box: { x: midX(c) - w / 2, y: bottom(r) + 3, w, h: text.length * LINE }, align: 'center' as const } };
    });
    // 中の駅は、上の縁をそろえる
    const top = Math.min(...drawn.map((d) => d.r.y));
    for (const d of drawn) { d.name.box.y += top - d.r.y; d.r.y = top; add(d.s, d.r, d.name); }
    const b = { ...fr, h: Math.max(fr.h, ...drawn.map((d) => bottom(d.name.box) + 6 - fr.y)) };
    box.set(f.id, b);
    frames.push({ id: f.id, name: f.name, box: b, tag: { x: b.x + 10, y: b.y - 21, w: tagWidth('同時に'), h: 20 } });
  }

  // 3) 枠の外の駅の名前：右に置く。となりの列の駅・帯・ケーブルの手前まで
  const outers = [...box].filter(([id]) => id !== 'start' && id !== END);
  const backTo = new Set(backs.flatMap((w) => [outer(w.from), outer(w.to)]));
  /** 差し戻しのケーブルの分も入れた、左の端 */
  const leftOf = (id: string, r: Rect): number => r.x - (backTo.has(id) ? 16 : 0);
  const holds = (b: Band, id: string): boolean => b.ids.includes(id);
  const depth = (id: string): number => bands.filter((b) => holds(b, id)).length;
  /** 帯のおおよその左の端と、縦の範囲（名前の幅を決める前なので、右の端はまだ分からない） */
  const rough = bands.map((b) => {
    const rs = outers.filter(([id]) => holds(b, id)), entry = box.get(b.to)!;
    return { b, x: Math.min(...rs.map(([id, r]) => leftOf(id, r) - pad * (depth(id) - depth(b.to) + 1))), y0: entry.y - 50, y1: Math.max(...rs.map(([, r]) => bottom(r))) + 26 };
  });
  const vertical = wires.filter((w) => w.kind !== 'return').flatMap((w) => w.points.slice(1).map((b, i) => ({ a: w.points[i]!, b }))).filter((s) => Math.abs(s.a.x - s.b.x) < 1);
  /** 高さ y0〜y1 の名前を x から右へ置くときの、使える幅 */
  const roomRight = (x: number, y0: number, y1: number, self: string): number => {
    const mine = rough.filter((q) => holds(q.b, self)), y2 = Math.min(y0, ...mine.map((q) => q.y0)), y3 = Math.max(y1, ...mine.map((q) => q.y1));
    // 帯の右の端は、中のいちばん長い名前で決まる。だから、帯の外の物とは、帯の高さ全体で比べる
    const same = (id: string): boolean => mine.every((q) => holds(q.b, id));
    const edges = [
      ...outers.filter(([id, r]) => id !== self && r.x > x && (same(id) ? crosses(r, y0, y1) : crosses(r, y2, y3))).map(([id, r]) => leftOf(id, r) - 4),
      ...rough.filter((q) => !holds(q.b, self) && q.x > x && q.y0 < y3 && q.y1 > y2).map((q) => q.x - 4),
      ...vertical.filter((s) => s.a.x * z > x && Math.min(s.a.y, s.b.y) * z < y1 && Math.max(s.a.y, s.b.y) * z > y0).map((s) => s.a.x * z - 6),
    ];
    return Math.min(Infinity, ...edges) - pad * mine.length - x;
  };
  const entries = new Set(bands.map((b) => b.to));
  for (const s of orderStages(m)) {
    const r = box.get(s.id);
    if (!r) continue;
    const put = (text: string[], x: number, y: number, align: 'left' | 'right'): void => {
      const w = Math.max(...text.map((t) => widthOf(t)));
      add(s, r, { lines: text, box: { x: align === 'left' ? x : x - w, y, w, h: text.length * LINE }, align });
    };
    if (isFork(s)) {
      const max: 1 | 2 = roomy ? 2 : 1;
      if (entries.has(s.id)) {
        // 帯の入口の仕分け：右上に帯の名前、右下に内側の帯の名前が来るので、名前は左下に置く
        const x = midX(r) - 10, left = Math.max(-Infinity, ...outers.filter(([id, q]) => id !== s.id && q.x < r.x && crosses(q, r.y - LINE, bottom(r) + 2 * LINE)).map(([, q]) => right(q) + 130));
        put(wrapName(s.label, clamp(x - left, 2 * NAME_SIZE, 8.6 * NAME_SIZE), max), x, bottom(r) + (roomy ? 1 : tight ? -4 : 0), 'right');
        continue;
      }
      // 仕分けは横へケーブルが出るので、名前は右上に置く
      const x = midX(r) + 10, text = wrapName(s.label, clamp(roomRight(x, r.y - max * LINE, r.y, s.id), 2 * NAME_SIZE, 12 * NAME_SIZE), max);
      put(text, x, r.y - text.length * LINE - 1, 'left');
      continue;
    }
    // 引ききったときは縦の間が狭い。上に帯の名前が来る入口と、下に「確認」の札が来る段は、1 行にする。40% より引いたら、どの段も 1 行
    const x = right(r) + 8, max: 1 | 2 = tight || (!roomy && (entries.has(s.id) || s.review)) ? 1 : 2, room = roomRight(x, midY(r) - LINE, midY(r) + LINE, s.id);
    const text = wrapName(s.label, clamp(room, 2 * NAME_SIZE, (max === 2 ? 8.6 : 12) * NAME_SIZE), max);
    put(text, x, midY(r) - (text.length * LINE) / 2, 'left');
  }

  // 4) ケーブル：通り道はふだんのまま。両端だけを、小さくなった駅まで延ばす。差し戻しは、名前が右にあるので駅の左に描く
  const farWires: FarWire[] = [], brackets: { ids: string[]; r: Rect }[] = [], tallest: { x: number; y0: number; y1: number }[] = [];
  const shown = new Set(bands.map((b) => `${b.from}:${b.name}`));
  for (const w of wires) {
    if (w.kind === 'return') continue;
    const pts = w.points.map((p) => ({ x: p.x * z, y: p.y * z })), from = box.get(outer(w.from)), to = box.get(outer(w.to));
    if (!from || !to || pts.length < 2) continue;
    const a = pts[0]!, b = pts[1]!, y = pts[pts.length - 2]!, e = pts[pts.length - 1]!;
    if (Math.abs(a.x - b.x) < 1) a.y = m.frames.some((f) => f.id === outer(w.from)) ? bottom(from) + 4 * k : midY(from);
    else a.x = midX(from);
    if (Math.abs(y.x - e.x) < 1) {
      const x = clamp(e.x, from === to ? e.x : to.x + 6, right(to) - 6);
      if (pts.length > 2) y.x = x;
      e.x = pts.length > 2 ? x : e.x;
      e.y = m.frames.some((f) => f.id === outer(w.to)) ? to.y - 4 * k : midY(to);
    }
    farWires.push({ kind: w.kind, points: pts, tag: w.kind === 'route' && w.label && !shown.has(`${w.from}:${w.label}`) ? routeTag(w.label, a, b, from) : null });
  }
  for (const w of [...backs].sort((p, q) => Math.abs(p.points[0]!.y - p.points.at(-1)!.y) - Math.abs(q.points[0]!.y - q.points.at(-1)!.y))) {
    const s = box.get(outer(w.from)), d = box.get(outer(w.to));
    if (!s || !d) continue;
    const y1 = midY(s), top = midY(d), step = roomy ? 14 : 9;
    const between = outers.filter(([, r]) => r !== s && r !== d && crosses(r, bottom(d), s.y) && r.x < s.x && right(r) > d.x).map(([, r]) => r.x);
    let x = Math.min(s.x, ...between) - step;
    while (tallest.some((t) => Math.abs(t.x - x) < 7 && t.y0 < y1 && t.y1 > top)) x -= 8;
    let pts: Point[];
    if (x > d.x + 12 && x < right(d) - 12) pts = [{ x: s.x, y: y1 }, { x, y: y1 }, { x, y: bottom(d) + 1 }];
    else if (Math.abs(midX(d) - midX(s)) < 60) {
      x = Math.min(x, d.x - step);
      pts = [{ x: s.x, y: y1 }, { x, y: y1 }, { x, y: top }, { x: d.x - 1, y: top }];
    } else {
      // 別の列の段へ戻す：戻す先のすぐ下を通って、下から入る
      const under = bottom(d) + 12;
      pts = [{ x: s.x, y: y1 }, { x, y: y1 }, { x, y: under }, { x: midX(d) - 8, y: under }, { x: midX(d) - 8, y: bottom(d) + 1 }];
    }
    tallest.push({ x, y0: top, y1 });
    brackets.push({ ids: [outer(w.from), outer(w.to)], r: { x: x - 3, y: Math.min(top, y1), w: 6, h: Math.abs(y1 - top) } });
    farWires.push({ kind: 'return', points: pts, tag: null });
  }

  // 5) 帯：中の駅・名前・枠・差し戻しを囲む。名前は、入口のケーブルの右、上の縁に重ねる
  const farBands: FarBand[] = [];
  // 内側の帯から決める（外側の帯は、内側の帯も囲む）
  for (const b of [...bands].sort((p, q) => p.ids.length - q.ids.length)) {
    const inside = stations.filter((s) => b.ids.includes(outer(s.id)));
    const parts = [...inside.flatMap((s) => [s.box, s.name.box, ...(s.review ? [s.review] : [])]), ...frames.filter((f) => b.ids.includes(f.id)).map((f) => f.box),
      ...farBands.filter((x) => x.ids.length < b.ids.length && x.ids.every((id) => b.ids.includes(id))).map((x) => x.box),
      ...brackets.filter((x) => x.ids.every((id) => b.ids.includes(id))).map((x) => x.r)];
    const all = union(parts), entry = box.get(b.to)!, name = stations.find((s) => s.id === b.to && !isFork(m.stages.find((x) => x.id === s.id)!))?.name.box;
    const h = clamp(56 * z, 24, 34), top = Math.min(all.y, entry.y, name?.y ?? Infinity) - h / 2 - (roomy ? 5 : 0);
    // ふちが、すぐ外を通るケーブルの線に重なるなら、その手前で止める
    const segs = farWires.filter((w) => w.kind !== 'return').flatMap((w) => w.points.slice(1).map((q, i) => ({ p: w.points[i]!, q }))), clear = 7 * k;
    const beside = segs.filter(({ p, q }) => Math.abs(p.x - q.x) < 1 && p.x < all.x && Math.min(p.y, q.y) < bottom(all) && Math.max(p.y, q.y) > top).map(({ p }) => p.x + clear);
    const below = segs.filter(({ p, q }) => Math.abs(p.y - q.y) < 1 && p.y > bottom(all) && Math.min(p.x, q.x) < right(all) && Math.max(p.x, q.x) > all.x).map(({ p }) => p.y - clear);
    const left = Math.min(all.x, Math.max(all.x - pad, ...beside)), low = Math.max(bottom(all), Math.min(bottom(all) + 8, ...below));
    const r = { x: left, y: top, w: right(all) + pad - left, h: low - top };
    const tag = { x: midX(entry) + 14, y: top - h / 2, w: widthOf(b.name, BAND_SIZE) + 26, h };
    r.w = Math.max(r.w, right(tag) + 8 - r.x);
    farBands.push({ ...b, box: r, tag, rect: grow(union(b.ids.map((id) => blockRect(m, id))), 24) });
  }
  // 外側を先に描いて、内側の帯を上に重ねる
  farBands.reverse();
  return { stations, frames, bands: farBands, terms, wires: farWires, scale: k };
}

/** 帯の無い行き先（終わり・2 つの行き先が落ち合う段）の名札：仕分けから出てすぐの、ケーブルの上 */
function routeTag(text: string, a: Point, b: Point, from: Rect): NonNullable<FarWire['tag']> {
  const w = tagWidth(text), side = Math.sign(b.x - a.x);
  if (Math.abs(b.y - a.y) < Math.abs(b.x - a.x)) return { text, w, at: { x: a.x + side * (from.w / 2 + 6 + w / 2), y: a.y } };
  return { text, w, at: { x: a.x + 10 + w / 2, y: bottom(from) + 10 } };
}
