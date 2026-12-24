// ケーブルの通り道：上から下へ（D0109）。段や枠をよけ、ほかのケーブルと同じ所を通らないようにずらす。
// 次の段と分岐は、相手のブロックの上の縁から 16px 手前（コンセントの面）に真上から入る。入ってくる本数だけコンセントを横に並べる。
// 差し戻しは、右の側面から出て、戻す先の右の側面に入る。右がふさがっているときは左を通る。純粋な関数だけ。
import { END, TERMINAL_SIZE, blockShape, blockSize, frameOf, orderStages } from './pipeModel.ts';
import type { PipeModel, Point, Rect } from './pipeModel.ts';

export type WireKind = 'start' | 'next' | 'route' | 'return';
export interface Wire {
  kind: WireKind;
  from: string;
  to: string;
  label?: string;
  /** つなぎを持っている段か枠の id（消すときに使う） */
  owner?: string;
  points: Point[];
}

/** 段の id・枠の id・'start'・'end' の四角 */
export function blockRect(m: PipeModel, id: string): Rect {
  if (id === 'start' || id === END) {
    const t = id === 'start' ? m.start : m.end;
    return { x: t.x, y: t.y, w: TERMINAL_SIZE.w, h: TERMINAL_SIZE.h };
  }
  const f = m.frames.find((x) => x.id === id);
  if (f) return { x: f.x, y: f.y, w: f.w, h: f.h };
  const s = m.stages.find((x) => x.id === id);
  if (!s) return { x: 0, y: 0, w: 0, h: 0 };
  const z = blockSize(s.kind);
  return { x: s.x, y: s.y, w: z.w, h: z.h };
}

type Edge = Omit<Wire, 'points'>;

function edges(m: PipeModel): Edge[] {
  const E: Edge[] = [];
  const first = orderStages(m)[0];
  if (first) { const f = frameOf(m, first); E.push({ kind: 'start', from: 'start', to: f ? f.id : first.id }); }
  for (const s of m.stages) {
    const inFrame = frameOf(m, s) !== null;
    if (!inFrame) {
      if (s.routes.length) s.routes.forEach((r) => E.push({ kind: 'route', from: s.id, to: r.to, label: r.key, owner: s.id }));
      else if (s.next) E.push({ kind: 'next', from: s.id, to: s.next, owner: s.id });
    }
    // 自分をやり直す判定は、差し替える先が無いのでケーブルにしない（カードの種類のとなりに書く。D0109）
    if (s.check.on && s.onFail && s.onFail !== s.id) E.push({ kind: 'return', from: s.id, to: s.onFail, owner: s.id });
  }
  for (const f of m.frames) if (f.next) E.push({ kind: 'next', from: f.id, to: f.next, owner: f.id });
  const exists = (id: string): boolean => id === END || m.stages.some((s) => s.id === id) || m.frames.some((f) => f.id === id);
  return E.filter((e) => exists(e.to));
}

const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

function hitsRect(a: Point, b: Point, r: Rect): boolean {
  const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
  for (let i = 0; i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, y = a.y + ((b.y - a.y) * i) / n;
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
  }
  return false;
}
const clear = (pts: Point[], obs: Rect[]): boolean => pts.every((p, i) => i === 0 || obs.every((r) => !hitsRect(pts[i - 1]!, p, r)));

/** ブロックのまわりの、ケーブルを通さない幅 */
const MARGIN = 8;
/** となりのケーブルとの間。これより近い所を同じ向きに走ると、重なって見える */
const LANE = 10;
/** コンセントの面から、手前で曲がる所まで（プラグの長さと、角の丸みの分） */
const TURN = 28;

/** ケーブルがよけるもの：枠の外の段・枠・始まり・終わり（つなぐ両端とその枠は除く） */
function obstacles(m: PipeModel, except: ReadonlySet<string>): Rect[] {
  const list: Rect[] = [];
  for (const s of m.stages) if (!except.has(s.id) && !frameOf(m, s)) list.push(blockRect(m, s.id));
  for (const f of m.frames) if (!except.has(f.id)) list.push(blockRect(m, f.id));
  for (const t of ['start', END]) if (!except.has(t)) list.push(blockRect(m, t));
  return list.map((r) => inflate(r, MARGIN));
}

/** 縦か横の区間が、四角の内側を通るか */
const crosses = (a: Point, b: Point, r: Rect): boolean =>
  Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h;

/** もう置いたケーブルの区間（縦か横） */
type Segment = readonly [Point, Point];
/** 区間 p が、置いてある区間 q と同じ所を通るか（向きが同じで、間が LANE より狭く、6px より長く並ぶ） */
function sharesLane([a, b]: Segment, [c, d]: Segment): boolean {
  const over = (u: 'x' | 'y'): number => Math.min(Math.max(a[u], b[u]), Math.max(c[u], d[u])) - Math.max(Math.min(a[u], b[u]), Math.min(c[u], d[u]));
  if (a.x === b.x && c.x === d.x) return Math.abs(a.x - c.x) < LANE && over('y') > 6;
  if (a.y === b.y && c.y === d.y) return Math.abs(a.y - c.y) < LANE && over('x') > 6;
  return false;
}

/** 同じ点と、まっすぐ続く点をまとめる */
function tidy(pts: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const a = out[out.length - 1], b = out[out.length - 2];
    if (a && a.x === p.x && a.y === p.y) continue;
    if (a && b && ((b.x === a.x && a.x === p.x) || (b.y === a.y && a.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

/**
 * 決まった形の候補がどれも段に当たるときの道探し：段の縁に沿った格子の上で、曲がる回数を抑えた最短の道（縦横だけ）。
 * a から b へ、障害物の外だけを通る。見つからなければ null。
 */
function detour(a: Point, b: Point, obs: Rect[]): Point[] | null {
  const pad = 6, xs = new Set([a.x, b.x]), ys = new Set([a.y, b.y]);
  for (const r of obs) { xs.add(r.x - pad); xs.add(r.x + r.w + pad); ys.add(r.y - pad); ys.add(r.y + r.h + pad); }
  const all = [...obs, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }];
  xs.add(Math.min(...all.map((r) => r.x)) - 40); xs.add(Math.max(...all.map((r) => r.x + r.w)) + 40);
  ys.add(Math.min(...all.map((r) => r.y)) - 40); ys.add(Math.max(...all.map((r) => r.y + r.h)) + 40);
  const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q), W = X.length;
  const inside = (x: number, y: number): boolean => obs.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
  const ok = (p: Point, q: Point): boolean => obs.every((r) => !hitsRect(p, q, r));
  const si = X.indexOf(a.x) + Y.indexOf(a.y) * W, ti = X.indexOf(b.x) + Y.indexOf(b.y) * W;
  const BEND = 60, DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // 状態 = 格子の点 × 来た向き。小さな二分ヒープで距離の短い順に広げる
  const dist = new Map<number, number>(), prev = new Map<number, number>(), heap: [number, number][] = [];
  const push = (d: number, k: number): void => {
    heap.push([d, k]);
    for (let i = heap.length - 1; i > 0;) { const j = (i - 1) >> 1; if (heap[j]![0] <= heap[i]![0]) break; [heap[i], heap[j]] = [heap[j]!, heap[i]!]; i = j; }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!];
        i = m;
      }
    }
    return top;
  };
  const start = si * 5 + 4;
  dist.set(start, 0);
  push(0, start);
  while (heap.length) {
    const [d, k] = pop();
    if (d > (dist.get(k) ?? Infinity)) continue;
    const node = Math.floor(k / 5), dir = k % 5;
    if (node === ti) {
      const pts: Point[] = [];
      for (let c: number | undefined = k; c !== undefined; c = prev.get(c)) { const n = Math.floor(c / 5); pts.unshift({ x: X[n % W]!, y: Y[Math.floor(n / W)]! }); }
      // 同じ向きに続く点をまとめる
      return pts.filter((p, i) => i === 0 || i === pts.length - 1 || !((pts[i - 1]!.x === p.x && p.x === pts[i + 1]!.x) || (pts[i - 1]!.y === p.y && p.y === pts[i + 1]!.y)));
    }
    const i = node % W, j = Math.floor(node / W);
    DIRS.forEach(([dx, dy], nd) => {
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni >= W || nj >= Y.length) return;
      const p = { x: X[i]!, y: Y[j]! }, q = { x: X[ni]!, y: Y[nj]! }, n = ni + nj * W;
      if ((n !== ti && inside(q.x, q.y)) || !ok(p, q)) return;
      const nk = n * 5 + nd, cost = d + Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + (dir !== 4 && dir !== nd ? BEND : 0);
      if (cost < (dist.get(nk) ?? Infinity)) { dist.set(nk, cost); prev.set(nk, k); push(cost, nk); }
    });
  }
  return null;
}

/** 通り道を選ぶときに見るもの：よける四角、つなぐ両端の四角、もう置いたケーブル */
interface Field { walls: Rect[]; from: Rect; to: Rect; used: readonly Segment[] }

const pathSegments = (pts: readonly Point[]): Segment[] => pts.slice(1).map((p, i) => [pts[i]!, p] as const);

/** 通れるか：ほかの物に当たらず、両端のブロックの中も横切らない（出る区間だけは、自分のブロックの縁から始まるので見ない） */
function passable(pts: readonly Point[], f: Field): boolean {
  const own = inflate(f.from, MARGIN), goal = inflate(f.to, MARGIN);
  return pathSegments(pts).every(([a, b], i) => !f.walls.some((r) => crosses(a, b, r)) && !(i > 0 && crosses(a, b, own)) && !crosses(a, b, goal));
}
const vacant = (pts: readonly Point[], f: Field): boolean => !pathSegments(pts).some((s) => f.used.some((u) => sharesLane(s, u)));

/** 候補を順に見て、通れて、ほかのケーブルとも重ならない最初の道。無ければ、重なってもよいので通れる最初の道。どれも通れなければ null */
function firstPath(candidates: Iterable<Point[]>, f: Field): Point[] | null {
  let shared: Point[] | null = null;
  for (const c of candidates) {
    const pts = tidy(c);
    if (!passable(pts, f)) continue;
    if (vacant(pts, f)) return pts;
    shared ??= pts;
  }
  return shared;
}

/** ケーブルが出る所。分岐は、ひし形の下・右・左の角 */
type Exit = 'down' | 'right' | 'left';

/** 縦の通路の候補：物のすぐ左か右を、寄り道の短い順に。それぞれ外へ 4 本ぶんまで */
function columns(p1: Point, p2: Point, f: Field, exit: Exit): number[] {
  const edges = [...f.walls, inflate(f.from, MARGIN), inflate(f.to, MARGIN)];
  const far = (x: number): number => Math.abs(x - p1.x) + Math.abs(x - p2.x);
  const xs: number[] = [];
  for (const r of edges) for (let k = 0; k < 4; k++) xs.push(r.x - 8 - k * LANE, r.x + r.w + 8 + k * LANE);
  const allowed = exit === 'down' ? xs : xs.filter((x) => (exit === 'right' ? x >= p1.x + 16 : x <= p1.x - 16));
  return [...new Set(allowed)].sort((a, b) => far(a) - far(b));
}

/** 次の段・分岐：縦と横だけでつなぐ。まっすぐ → 相手のすぐ上で 1 回だけ横へ → 縦の通路を通って回る、の順に試す */
function* forwardPaths(p1: Point, p2: Point, f: Field, exit: Exit): Generator<Point[]> {
  const above = [0, 1, 2, 3, 4].map((k) => p2.y - TURN - k * LANE);
  if (exit === 'down') {
    if (p1.x === p2.x && p2.y > p1.y) yield [p1, p2];
    for (const y of above) if (y >= p1.y + 6) yield [p1, { x: p1.x, y }, { x: p2.x, y }, p2];
  } else if (p2.y > p1.y + TURN && (exit === 'right' ? p2.x >= p1.x + 16 : p2.x <= p1.x - 16)) yield [p1, { x: p2.x, y: p1.y }, p2];
  for (const x of columns(p1, p2, f, exit)) {
    for (const y of above) {
      if (exit !== 'down') yield [p1, { x, y: p1.y }, { x, y }, { x: p2.x, y }, p2];
      else for (const out of [18, 28, 38]) yield [p1, { x: p1.x, y: p1.y + out }, { x, y: p1.y + out }, { x, y }, { x: p2.x, y }, p2];
    }
  }
}

function routeForward(p1: Point, p2: Point, f: Field, exit: Exit): Point[] {
  const found = firstPath(forwardPaths(p1, p2, f, exit), f);
  if (found) return found;
  // どの形も当たるときは、段をよけて道を探す。それでも無ければ（ブロックが重なっているときなど）、相手のすぐ上で横へ曲がる
  const out = exit === 'down' ? { x: p1.x, y: p1.y + 14 } : { x: p1.x + (exit === 'right' ? 14 : -14), y: p1.y };
  const near = { x: p2.x, y: p2.y - 14 };
  const path = detour(out, near, [...f.walls, inflate(f.from, MARGIN), inflate(f.to, MARGIN)]);
  if (path) return tidy([p1, ...path, p2]);
  const y = p2.y - TURN;
  return tidy(exit === 'down' ? [p1, { x: p1.x, y }, { x: p2.x, y }, p2] : [p1, out, { x: out.x, y }, { x: p2.x, y }, p2]);
}

/** 差し戻し：側面から出て、外側の縦の通路を通り、戻す先の同じ側の側面に入る */
function* returnPaths(p1: Point, p2: Point, f: Field, side: 1 | -1, from: number, to: number): Generator<Point[]> {
  const base = side > 0 ? Math.max(f.from.x + f.from.w, f.to.x + f.to.w) : -Math.min(f.from.x, f.to.x);
  for (let k = from; k < to; k++) {
    const x = side * (base + 16 + TURN + k * LANE);
    yield [p1, { x, y: p1.y }, { x, y: p2.y }, p2];
  }
}

/** 右の近く → 左の近く → 右の遠く → 左の遠く、の順に空いている通路を探す。ends は側面ごとの、出る点と入る点 */
function routeReturn(ends: (side: 1 | -1) => [Point, Point], f: Field): Point[] {
  for (const [from, to] of [[0, 16], [16, 80]] as const) {
    for (const side of [1, -1] as const) {
      const found = firstPath(returnPaths(...ends(side), f, side, from, to), f);
      if (found) return found;
    }
  }
  const walls = [...f.walls, inflate(f.from, MARGIN), inflate(f.to, MARGIN)];
  for (const side of [1, -1] as const) {
    const [p1, p2] = ends(side);
    const path = detour({ x: p1.x + side * 14, y: p1.y }, { x: p2.x + side * 14, y: p2.y }, walls);
    if (path) return tidy([p1, ...path, p2]);
  }
  const [p1, p2] = ends(1);
  return returnPaths(p1, p2, f, 1, 0, 1).next().value as Point[];
}

const isBranch = (m: PipeModel, id: string): boolean => m.stages.some((s) => s.id === id && blockShape(s.kind) === 'diamond');

/** ブロックの側面の、高さ y での x。ひし形は、角へ向かって斜めに狭くなる */
function sideAt(m: PipeModel, id: string, y: number, side: 1 | -1): number {
  const r = blockRect(m, id), half = r.w / 2;
  const reach = isBranch(m, id) ? half * (1 - Math.min(1, Math.abs(y - (r.y + r.h / 2)) / (r.h / 2))) : half;
  return r.x + half + side * reach;
}

/** 分岐のケーブルごとの、出る角。真下に見える行き先が 1 本だけ下から、ほかは右か左の角から */
function exitsOf(m: PipeModel, from: string, list: readonly Edge[]): Map<Edge, Exit> {
  const r = blockRect(m, from), cx = r.x + r.w / 2, bottom = r.y + r.h;
  const at = (e: Edge): Rect => blockRect(m, e.to);
  const mid = (e: Edge): number => at(e).x + at(e).w / 2;
  const open = (e: Edge): boolean => {
    if (at(e).y < bottom || Math.abs(mid(e) - cx) > r.w / 2) return false;
    const walls = obstacles(m, new Set([from, e.to])), y = at(e).y - 16 - TURN;
    return !walls.some((w) => crosses({ x: cx, y: bottom }, { x: cx, y }, w) || crosses({ x: cx, y }, { x: mid(e), y }, w));
  };
  const straight = [...list].filter(open).sort((a, b) => Math.abs(mid(a) - cx) - Math.abs(mid(b) - cx))[0];
  return new Map(list.map((e) => [e, e === straight ? 'down' : mid(e) > cx ? 'right' : 'left']));
}

/**
 * ケーブルの通り道。ignore の段はよける相手にしない（つながっていない段を引いてケーブルの上に重ねるとき、
 * ケーブルが段をよけて逃げると、間に挟む先が見つからなくなるため）。
 */
export function layoutWires(model: PipeModel, o: { ignore?: string } = {}): Wire[] {
  const m = o.ignore ? { ...model, stages: model.stages.filter((s) => s.id !== o.ignore) } : model;
  const E = edges(m), forward = E.filter((e) => e.kind !== 'return'), back = E.filter((e) => e.kind === 'return');
  /** 差し戻しがつながる四角：枠の中の段は、その枠 */
  const outer = (id: string): string => { const s = m.stages.find((x) => x.id === id); return (s && frameOf(m, s)?.id) ?? id; };
  const by = (list: readonly Edge[], key: (e: Edge) => string): Map<string, Edge[]> => {
    const g = new Map<string, Edge[]>();
    for (const e of list) g.set(key(e), [...(g.get(key(e)) ?? []), e]);
    return g;
  };

  // 出る所：ふつうは下の縁の真ん中。分岐は角（同じ角から何本も出るときは、行き先が遠いものほど上から出す）
  const exit = new Map<Edge, Exit>(), p1 = new Map<Edge, Point>(), routed = new Set<string>();
  for (const [from, list] of by(forward, (e) => e.from)) {
    const r = blockRect(m, from), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const stage = m.stages.find((s) => s.id === from);
    if (!list.some((e) => e.kind === 'route')) {
      const bottom = r.y + r.h - (stage && blockShape(stage.kind) === 'document' ? 12 : 0); // 書類の形は、下の縁が波で浅い
      for (const e of list) { exit.set(e, 'down'); p1.set(e, { x: cx, y: bottom }); }
      continue;
    }
    const chosen = exitsOf(m, from, list);
    for (const [e, x] of chosen) { exit.set(e, x); if (x === 'down') p1.set(e, { x: cx, y: r.y + r.h }); }
    for (const [name, side] of [['right', 1], ['left', -1]] as const) {
      const same = list.filter((e) => chosen.get(e) === name);
      const reach = (e: Edge): number => { const b = blockRect(m, e.to); return e.to === END ? Infinity : Math.abs(b.x + b.w / 2 - cx) + (name === 'left' ? b.y : 0); };
      if (same.length) routed.add(`${from}:${side}`);
      same.sort((a, b) => reach(b) - reach(a)).forEach((e, i) => { const y = cy + (i - (same.length - 1) / 2) * 22; p1.set(e, { x: sideAt(m, from, y, side), y }); });
    }
  }

  // 入る所：上の縁の 16px 手前。何本も入るときは、電源タップのようにコンセントを横に 26px ずつ並べる。真上から来る 1 本は真ん中に置く
  const p2 = new Map<Edge, Point>();
  for (const [to, list] of by(forward, (e) => e.to)) {
    const r = blockRect(m, to), cx = r.x + r.w / 2, n = list.length;
    const from = (e: Edge): number => p1.get(e)!.x;
    const sorted = [...list].sort((a, b) => from(a) - from(b)), plumb = sorted.findIndex((e) => from(e) === cx);
    const gap = n > 1 ? Math.min(26, (r.w - 28) / (n - 1)) : 0, room = (r.w - 28) / 2;
    const first = Math.max(-room, Math.min(room - (n - 1) * gap, plumb >= 0 && exit.get(sorted[plumb]!) === 'down' ? -plumb * gap : (-(n - 1) * gap) / 2));
    sorted.forEach((e, i) => p2.set(e, { x: cx + first + i * gap, y: r.y - 16 }));
  }
  /** 差し戻しの、側面での高さ。1 つの側面に何本も集まるときと、分岐の角から出るケーブルがあるときは、縦にずらす */
  const slots = new Map<string, Edge[]>();
  for (const e of back) for (const id of [outer(e.from), outer(e.to)]) slots.set(id, [...(slots.get(id) ?? []), e]);
  const slotY = (id: string, e: Edge, side: 1 | -1): number => {
    const r = blockRect(m, id), list = slots.get(id) ?? [e], i = list.indexOf(e);
    return r.y + r.h / 2 + (routed.has(`${id}:${side}`) ? -26 * (i + 1) : (i - (list.length - 1) / 2) * 26);
  };

  const used: Segment[] = [], points = new Map<Edge, Point[]>();
  const place = (e: Edge, pts: Point[]): void => { points.set(e, pts); used.push(...pathSegments(pts)); };
  const field = (from: string, to: string): Field => ({ walls: obstacles(m, new Set([from, to])), from: blockRect(m, from), to: blockRect(m, to), used });
  // 短いケーブルから先に通り道を取る（長いケーブルが外側を回る）。差し戻しは最後
  const span = (e: Edge): number => { const a = blockRect(m, e.from), b = blockRect(m, e.to); return Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y - b.y); };
  for (const e of [...forward].sort((a, b) => span(a) - span(b))) place(e, routeForward(p1.get(e)!, p2.get(e)!, field(e.from, e.to), exit.get(e)!));
  for (const e of [...back].sort((a, b) => span(a) - span(b))) {
    const from = outer(e.from), to = outer(e.to);
    place(e, routeReturn((side) => {
      const y1 = slotY(from, e, side), y2 = slotY(to, e, side);
      return [{ x: sideAt(m, from, y1, side), y: y1 }, { x: sideAt(m, to, y2, side) + side * 16, y: y2 }];
    }, field(from, to)));
  }
  return [...forward, ...back].map((e) => ({ ...e, points: points.get(e)! }));
}

/** 線を角の丸い SVG の path にする */
export function roundedPath(pts: Point[], r = 9): string {
  if (pts.length < 3) return `M ${pts[0]!.x} ${pts[0]!.y} L ${pts[pts.length - 1]!.x} ${pts[pts.length - 1]!.y}`;
  let d = `M ${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!, a = pts[i - 1]!, b = pts[i + 1]!;
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    const s = { x: p.x + ((a.x - p.x) * k) / (la || 1), y: p.y + ((a.y - p.y) * k) / (la || 1) };
    const t = { x: p.x + ((b.x - p.x) * k) / (lb || 1), y: p.y + ((b.y - p.y) * k) / (lb || 1) };
    d += ` L ${s.x} ${s.y} Q ${p.x} ${p.y} ${t.x} ${t.y}`;
  }
  const z = pts[pts.length - 1]!;
  return `${d} L ${z.x} ${z.y}`;
}

/** 点 p から tol 以内を通る「次の段」のケーブルのうち、いちばん近いものの番号（無ければ -1）。間に挟む先を探すのに使う。描いた曲線（curvePoints）で測る */
export function nearestWire(wires: readonly Wire[], p: Point, tol: number): number {
  let best = -1, bestD = tol;
  wires.forEach((w, i) => {
    if (w.kind !== 'next') return;
    const c = curvePoints(w.points);
    for (let k = 1; k < c.length; k++) {
      const d = segDist(p, c[k - 1]!, c[k]!);
      if (d <= bestD) { bestD = d; best = i; }
    }
  });
  return best;
}

// ---- コンセントの外形と、ケーブルの曲線（D0007） ----

export interface Box { x: number; y: number; w: number; h: number }
/** コンセントの外形（差し込む点を原点に、ケーブルが入ってくる向きを +x にとる。ブロックの縁の 16px 手前から） */
export const SOCKET_BOX: Box = { x: -1, y: -12, w: 15, h: 24 };

/** まだ何も差さっていないコンセント（枠の外の段・枠・終わりの、上 16px・横の中央）。wires は差さっているケーブル */
export function emptySockets(m: PipeModel, wires: readonly Wire[]): { id: string; x: number; y: number }[] {
  const filled = new Set(wires.filter((w) => w.kind !== 'return').map((w) => w.to));
  return [...m.stages.filter((s) => !frameOf(m, s)).map((s) => s.id), ...m.frames.map((f) => f.id), END]
    .filter((id) => !filled.has(id))
    .map((id) => { const r = blockRect(m, id); return { id, x: r.x + r.w / 2, y: r.y - 16 }; });
}

/** path に書く数（小数 2 桁まで。-0 は 0） */
const n2 = (v: number): number => Math.round(v * 100) / 100 + 0;
const pt = (p: Point): string => `${n2(p.x)} ${n2(p.y)}`;
/** 4分の1の円を3次ベジェで近づけるときの係数 */
const KAPPA = 0.5523;

/** 折れ線の角ごとの、曲がり始め s・制御点 c1 c2・曲がり終わり t（半径はとなりの区間の半分までに縮める） */
function corners(pts: Point[], r: number): { s: Point; c1: Point; c2: Point; t: Point }[] {
  const out: { s: Point; c1: Point; c2: Point; t: Point }[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!, a = pts[i - 1]!, b = pts[i + 1]!;
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    const s = { x: p.x + ((a.x - p.x) * k) / (la || 1), y: p.y + ((a.y - p.y) * k) / (la || 1) };
    const t = { x: p.x + ((b.x - p.x) * k) / (lb || 1), y: p.y + ((b.y - p.y) * k) / (lb || 1) };
    out.push({ s, c1: { x: s.x + (p.x - s.x) * KAPPA, y: s.y + (p.y - s.y) * KAPPA }, c2: { x: t.x + (p.x - t.x) * KAPPA, y: t.y + (p.y - t.y) * KAPPA }, t });
  }
  return out;
}

/**
 * 置いたケーブル：通り道の折れ線の角を、半径 r の3次ベジェで大きく回る SVG の path（流線型）。
 * 最後の区間はまっすぐなまま入るので、プラグとコンセントの向きは最後の区間の向き。
 */
export function cablePath(pts: Point[], r = 24): string {
  const a = pts[0]!, z = pts[pts.length - 1]!;
  if (pts.length < 3) {
    const c1 = { x: a.x + (z.x - a.x) / 3, y: a.y + (z.y - a.y) / 3 }, c2 = { x: a.x + ((z.x - a.x) * 2) / 3, y: a.y + ((z.y - a.y) * 2) / 3 };
    return `M ${pt(a)} C ${pt(c1)} ${pt(c2)} ${pt(z)}`;
  }
  let d = `M ${pt(a)}`;
  for (const c of corners(pts, r)) d += ` L ${pt(c.s)} C ${pt(c.c1)} ${pt(c.c2)} ${pt(c.t)}`;
  return `${d} L ${pt(z)}`;
}

/** ひも：渡した点をすべて通るなめらかな SVG の path（Catmull-Rom を3次ベジェにする） */
export function smoothPath(pts: Point[]): string {
  let d = `M ${pt(pts[0]!)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

/** cablePath と同じ曲線を、細かい点の並びにする（間に挟む先の探索や、曲線の向きを測るのに使う） */
export function curvePoints(pts: Point[], r = 24): Point[] {
  if (pts.length < 3) return pts.map((p) => ({ ...p }));
  const out: Point[] = [{ ...pts[0]! }];
  const bez = (a: Point, b: Point, c: Point, d: Point, t: number): Point => {
    const u = 1 - t;
    return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y };
  };
  for (const c of corners(pts, r)) for (let k = 0; k <= 8; k++) out.push(bez(c.s, c.c1, c.c2, c.t, k / 8));
  out.push({ ...pts[pts.length - 1]! });
  // 同じ点が続くところはまとめる（向きを測るとき、長さ 0 の区間にならないように）
  return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1]!.x, p.y - out[i - 1]!.y) > 1e-9);
}

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
