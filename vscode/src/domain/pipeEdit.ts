// 作業台の編集：複製・コピー・貼り付け・まとめて消す・枠に入れる/出す・つなぎをすべて外す・囲んで選ぶ。純粋な関数だけ。
// 枠に入っているかは位置で決まる（段の中心が枠の中）ので、枠に入れる・出すは段を動かすことで行う。
import { FRAME_PAD, blockSize, frameOf, freeSpot, membersOf } from './pipeModel.ts';
import type { Access, BlockKind, FrameModel, PipeModel, Point, Rect, StageModel } from './pipeModel.ts';
import { settleOrder } from './pipeOrder.ts';

/** 段の権限を変える。read にすると writes を、docs 以外にすると docs_dir を空にする（画面から作れない組み合わせを持たないため） */
export function setAccess(stage: StageModel, access: Access): void {
  stage.access = access;
  if (access === 'read') stage.writes = [];
  if (access !== 'docs') stage.docsDir = '';
}

/** 段の種類を変える。大きさが変わっても、段の中心は同じ縦の線に残す（まっすぐ下りるケーブルが折れないように） */
export function setKind(stage: StageModel, kind: BlockKind): void {
  stage.x += (blockSize(stage.kind).w - blockSize(kind).w) / 2;
  stage.kind = kind;
}

/** 写したもの（モデルとは切り離した写し） */
export interface Clip { stages: StageModel[]; frames: FrameModel[] }
export interface EditResult { changed: boolean; message: string }

const snap = (v: number): number => Math.round(v / 10) * 10;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const stageOf = (m: PipeModel, id: string): StageModel | undefined => m.stages.find((s) => s.id === id);
const frameById = (m: PipeModel, id: string): FrameModel | undefined => m.frames.find((f) => f.id === id);

/** ids の段・枠を写す。枠を写すときは中の段も一緒に写す */
export function copyItems(m: PipeModel, ids: readonly string[]): Clip {
  const frames = m.frames.filter((f) => ids.includes(f.id));
  const kids = new Set(frames.flatMap((f) => membersOf(m, f).map((s) => s.id)));
  const stages = m.stages.filter((s) => ids.includes(s.id) || kids.has(s.id));
  return clone({ stages, frames });
}

/** 重ならない名前：base が使われていれば base-2, base-3 … */
function uniqueName(base: string, taken: Set<string>): string {
  const root = base.replace(/-\d+$/, '');
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${root}-${n}`)) n++;
  return `${root}-${n}`;
}

/**
 * 写したものを offset だけずらして貼る。id は newId で新しくし、name・成果物・枠の名前は重ならないよう番号をつける。
 * 写したもの同士のつながりは貼った先どうしにつけ替え、外へのつながり（終わりも含む）は外す。貼った id を返す。
 */
export function pasteClip(m: PipeModel, clip: Clip, offset: Point, newId: (prefix: string) => string): string[] {
  const c = clone(clip);
  const map = new Map<string, string>();
  c.stages.forEach((s) => map.set(s.id, newId('s')));
  c.frames.forEach((f) => map.set(f.id, newId('f')));
  const to = (id: string | null): string | null => (id !== null && map.has(id) ? map.get(id)! : null);
  const names = new Set(m.stages.map((s) => s.name)), outputs = new Set(m.stages.map((s) => s.output)), groups = new Set(m.frames.map((f) => f.name));
  const added: string[] = [];
  for (const s of c.stages) {
    const old = s.name;
    s.id = map.get(s.id)!;
    s.name = uniqueName(old, names);
    names.add(s.name);
    if (outputs.has(s.output)) {
      const stems = new Set([...outputs].map((o) => o.replace(/\.md$/, '')));
      s.output = `${uniqueName(s.name, stems)}.md`;
    }
    outputs.add(s.output);
    s.next = to(s.next);
    s.onFail = to(s.onFail);
    s.routes = s.routes.filter((r) => map.has(r.to)).map((r) => ({ ...r, to: map.get(r.to)! }));
    s.x = snap(s.x + offset.x);
    s.y = snap(s.y + offset.y);
    m.stages.push(s);
    added.push(s.id);
  }
  for (const f of c.frames) {
    f.id = map.get(f.id)!;
    f.name = uniqueName(f.name, groups);
    groups.add(f.name);
    f.next = to(f.next);
    f.x = snap(f.x + offset.x);
    f.y = snap(f.y + offset.y);
    m.frames.push(f);
    added.push(f.id);
  }
  settleOrder(m);
  return added;
}

/** 段・枠を消し、消したものへのつながりをすべて外す（枠だけを消したときは、中の段は残る） */
export function deleteItems(m: PipeModel, ids: readonly string[]): { stages: number; frames: number } {
  const gone = new Set(ids);
  const before = { stages: m.stages.length, frames: m.frames.length };
  m.stages = m.stages.filter((s) => !gone.has(s.id));
  m.frames = m.frames.filter((f) => !gone.has(f.id));
  for (const s of m.stages) {
    if (s.next !== null && gone.has(s.next)) s.next = null;
    if (s.onFail !== null && gone.has(s.onFail)) s.onFail = null;
    s.routes = s.routes.filter((r) => !gone.has(r.to));
  }
  for (const f of m.frames) if (f.next !== null && gone.has(f.next)) f.next = null;
  return { stages: before.stages - m.stages.length, frames: before.frames - m.frames.length };
}

/** 段に入ってくるつなぎ（ほかの段の next・分岐・差し戻し、枠の next）があるか */
function hasIncoming(m: PipeModel, id: string): boolean {
  return m.stages.some((s) => s.id !== id && (s.next === id || s.onFail === id || s.routes.some((r) => r.to === id))) || m.frames.some((f) => f.next === id);
}

/** どことも、つながっていない段か（枠の外にあり、出るつなぎも入るつなぎも無い） */
export function isLoose(m: PipeModel, id: string): boolean {
  const s = stageOf(m, id);
  if (!s || frameOf(m, s)) return false;
  return s.next === null && s.onFail === null && s.routes.length === 0 && !hasIncoming(m, id);
}

/** 段に出入りするつなぎがあるか（ケーブルをすべて抜く、を使えるか） */
export function hasLinks(m: PipeModel, id: string): boolean {
  const s = stageOf(m, id);
  if (!s) return false;
  return s.next !== null || s.onFail !== null || s.routes.length > 0 || hasIncoming(m, id);
}

/** 段に出入りするつなぎを、すべて外す（差し戻しを外しても判定は残し、その段をやり直すにする。判定を切るのはスイッチだけ） */
export function unplugAll(m: PipeModel, id: string): boolean {
  const s = stageOf(m, id);
  if (!s || !hasLinks(m, id)) return false;
  s.next = null;
  s.routes = [];
  s.onFail = null;
  for (const x of m.stages) {
    if (x === s) continue;
    if (x.next === id) x.next = null;
    if (x.onFail === id) x.onFail = null;
    x.routes = x.routes.filter((r) => r.to !== id);
  }
  for (const f of m.frames) if (f.next === id) f.next = null;
  return true;
}

/** 枠に入れられない理由（入れられるなら null） */
export function frameInBlocker(s: StageModel): string | null {
  if (s.routes.length) return '分岐を持つ段は、並列の枠に入れられません';
  if (s.review) return '人の確認がある段は、並列の枠に入れられません';
  return null;
}

/** 枠 f を、kids がすべて余白を取って入るまで広げる。右へ伸びて重なるときは、右にあるものを同じだけ右へずらす（重なった段が、枠の段になってしまわないように） */
function growFrame(m: PipeModel, f: FrameModel, kids: readonly StageModel[]): void {
  const rects = kids.map((s) => ({ x: s.x, y: s.y, ...blockSize(s.kind) })), right = f.x + f.w;
  const w = Math.max(f.w, ...rects.map((r) => r.x + r.w + FRAME_PAD.side - f.x)), h = Math.max(f.h, ...rects.map((r) => r.y + r.h + FRAME_PAD.bottom - f.y));
  const outside = [
    ...m.stages.filter((s) => !kids.includes(s) && !frameOf(m, s)).map((s) => ({ r: { x: s.x, y: s.y, ...blockSize(s.kind) }, items: [s as Point] })),
    ...m.frames.filter((x) => x !== f).map((x) => ({ r: { x: x.x, y: x.y, w: x.w, h: x.h }, items: [x as Point, ...membersOf(m, x)] })),
  ].filter((u) => u.r.x >= right);
  const near = outside.filter((u) => u.r.y < f.y + h && u.r.y + u.r.h > f.y).map((u) => u.r.x);
  const shift = near.length && w > f.w ? Math.ceil(Math.max(0, f.x + w + 60 - Math.min(...near)) / 10) * 10 : 0;
  if (shift > 0) for (const u of outside) for (const it of u.items) it.x += shift;
  Object.assign(f, { w, h });
}

/** 段を枠の中（中の段の右どなり）へ動かす。入りきらなければ枠を広げる。next と差し戻しは外す */
export function putInFrame(m: PipeModel, ids: readonly string[], frameId: string): EditResult {
  const f = frameById(m, frameId);
  if (!f) return { changed: false, message: '枠が見つかりません' };
  const stages = ids.map((id) => stageOf(m, id)).filter((s): s is StageModel => !!s);
  if (!stages.length) return { changed: false, message: '枠に入れる段がありません' };
  for (const s of stages) {
    const why = frameInBlocker(s);
    if (why) return { changed: false, message: `${s.label}：${why}` };
  }
  let cut = false;
  const kids = membersOf(m, f).filter((x) => !stages.includes(x));
  for (const s of stages) {
    const last = kids.reduce<StageModel | null>((a, x) => (a && a.x + blockSize(a.kind).w >= x.x + blockSize(x.kind).w ? a : x), null);
    s.x = last ? last.x + blockSize(last.kind).w + FRAME_PAD.gap : f.x + FRAME_PAD.side;
    s.y = last ? last.y : f.y + FRAME_PAD.top;
    kids.push(s);
    growFrame(m, f, kids);
    if (s.next !== null || s.onFail !== null) cut = true;
    s.next = null;
    s.onFail = null;
  }
  settleOrder(m);
  const names = stages.map((s) => `「${s.label}」`).join('');
  return { changed: true, message: `${names}を並列の枠「${f.name}」に入れました${cut ? '（枠の中の段は次の段・差し戻しを持てないので、外しました）' : ''}` };
}

/** 段を枠の外（枠の右の空いた場所）へ出す */
export function takeOutOfFrame(m: PipeModel, id: string): EditResult {
  const s = stageOf(m, id), f = s ? frameOf(m, s) : null;
  if (!s || !f) return { changed: false, message: '枠の中の段ではありません' };
  const z = blockSize(s.kind);
  const p = freeSpot(m, z, { x: f.x + f.w + 60 + z.w / 2, y: s.y + z.h / 2 });
  s.x = p.x;
  s.y = p.y;
  settleOrder(m);
  return { changed: true, message: `「${s.label}」を並列の枠「${f.name}」から出しました` };
}

const norm = (r: Rect): Rect => ({ x: Math.min(r.x, r.x + r.w), y: Math.min(r.y, r.y + r.h), w: Math.abs(r.w), h: Math.abs(r.h) });
const inside = (a: Rect, r: Rect): boolean => a.x >= r.x && a.y >= r.y && a.x + a.w <= r.x + r.w && a.y + a.h <= r.y + r.h;

/** 囲んだ四角にまるごと入る段と枠の id（段が先、それぞれモデルの順） */
export function itemsInRect(m: PipeModel, rect: Rect): string[] {
  const r = norm(rect);
  return [
    ...m.stages.filter((s) => inside({ x: s.x, y: s.y, ...blockSize(s.kind) }, r)).map((s) => s.id),
    ...m.frames.filter((f) => inside(f, r)).map((f) => f.id),
  ];
}

/**
 * n 回目に貼るときのずらし方。段だけなら少しずつ（40 ずつ）ずらす。
 * 枠を含むときは、写したものの幅＋60 ずつ右へずらす（枠どうしが重なると、写した段の中心が元の枠に入り、元の枠の段になってしまうため。
 * 下には、流れの続きの段がある）。
 */
export function pasteOffset(clip: Clip, n: number): Point {
  if (!clip.frames.length) return { x: 40 * n, y: 40 * n };
  const lefts = [...clip.frames.map((f) => f.x), ...clip.stages.map((s) => s.x)];
  const rights = [...clip.frames.map((f) => f.x + f.w), ...clip.stages.map((s) => s.x + blockSize(s.kind).w)];
  return { x: snap(Math.max(...rights) - Math.min(...lefts) + 60) * n, y: 0 };
}
