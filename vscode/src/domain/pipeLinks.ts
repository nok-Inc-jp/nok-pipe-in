// ケーブルの抜き差し：新しくつなぐ・つないだケーブルの先を差し直す・抜く・間に挟む。純粋な関数だけ。
// つなぐ向きは上下で決まる（下なら進む、上なら差し戻し。D0109）。つないだあとの段の順番は settleOrder が決める。
// 差し直しても種類（次の段・分岐・差し戻し）はそのままで、行き先だけ変わる。合わない先や輪になる先は、理由を返して何も変えない。
import { END, frameOf, membersOf, orderStages } from './pipeModel.ts';
import type { FrameModel, PipeModel, Rect, StageModel } from './pipeModel.ts';
import { settleOrder } from './pipeOrder.ts';
import { blockRect } from './pipeWires.ts';
import type { Wire } from './pipeWires.ts';
import { isLoose } from './pipeEdit.ts';

export interface PlugResult {
  changed: boolean;
  message: string;
  /** 差し直した先（枠の中の段へ差したときは枠）。変わったときだけ */
  to?: string;
}

const no = (message: string): PlugResult => ({ changed: false, message });
const stageOf = (m: PipeModel, id: string): StageModel | undefined => m.stages.find((s) => s.id === id);
const frameById = (m: PipeModel, id: string): FrameModel | undefined => m.frames.find((f) => f.id === id);
const nameOf = (m: PipeModel, id: string): string =>
  id === END ? '終わり' : stageOf(m, id)?.label ?? (frameById(m, id) ? `並列の枠「${frameById(m, id)!.name}」` : id);

/** 段が枠の中にあれば、その枠の id */
const outerOf = (m: PipeModel, id: string): string => { const s = stageOf(m, id); return (s && frameOf(m, s)?.id) ?? id; };

/** to は from より下にあるか。同じ高さなら、順番があとのほうを下と見なす。終わりは、どこにあっても先 */
function isBelow(m: PipeModel, from: string, to: string): boolean {
  if (to === END) return true;
  const mid = (id: string): number => { const r = blockRect(m, outerOf(m, id)); return r.y + r.h / 2; };
  if (Math.abs(mid(to) - mid(from)) >= 1) return mid(to) > mid(from);
  const ord = orderStages(m), pos = (id: string): number => ord.findIndex((s) => s.id === id || frameOf(m, s)?.id === id);
  return pos(to) > pos(from);
}

const LOOP = 'つなぐと輪になるので、つなげません（先に流れる段と、あとに流れる段が入れ替わってしまいます）';

/** つなぎを書き換えて、順番を決め直す。書き換えたせいで輪になるなら、元に戻して false */
function relink(m: PipeModel, change: () => void): boolean {
  const order = m.stages, settled = settleOrder(m);
  m.stages = order;
  const stages = order.map((s) => ({ next: s.next, onFail: s.onFail, routes: s.routes.map((r) => ({ ...r })), check: { ...s.check } })), frames = m.frames.map((f) => f.next);
  change();
  if (settleOrder(m) || !settled) return true;
  order.forEach((s, i) => Object.assign(s, stages[i]));
  m.frames.forEach((f, i) => { f.next = frames[i]!; });
  return false;
}

/**
 * from のプラグを to のコンセントへ差して、新しくつなぐ。下にある段なら次の段（仕分けからは分岐）、上にある段なら差し戻し、
 * 自分ならやり直し。from は枠の外の段か、並列の枠。
 */
export function plugIn(m: PipeModel, from: string, to: string): PlugResult {
  const src = stageOf(m, from), frame = frameById(m, from), toFrame = frameById(m, to);
  if (!src && !frame) return { changed: false, message: '' };
  if (to === 'start') return no('始まりには差せません（始まりからは、1 番の段へ自動でつながります）');
  if (to !== END && !stageOf(m, to) && !toFrame) return no('差す先が見つかりません');
  if (src && frameOf(m, src)) return no('並列の枠の中の段からはつなげません。枠の下のプラグを差してください');
  if (toFrame && toFrame !== frame && membersOf(m, toFrame).length === 0) return no('中に段のない枠には差せません');
  if (src && to === from) {
    if (!relink(m, () => { src.check.on = true; src.onFail = null; })) return no(LOOP);
    return { changed: true, message: `${src.label}：判定に通らなければ、自分をやり直します`, to };
  }
  const dest = outerOf(m, to), forward = isBelow(m, from, to);
  if (frame) {
    if (dest === from) return { changed: false, message: '' };
    if (!forward) return no('並列の枠からは、下にある段へだけつなげます');
    if (!relink(m, () => { frame.next = dest; })) return no(LOOP);
    return { changed: true, message: `${nameOf(m, from)} → ${nameOf(m, dest)}`, to: dest };
  }
  if (!forward) {
    if (toFrame) return no('差し戻しは、枠ではなく段へ差してください');
    if (!relink(m, () => { src!.check.on = true; src!.check.verdict = true; src!.onFail = to; })) return no(LOOP);
    return { changed: true, message: `${src!.label}：判定に通らなければ「${nameOf(m, to)}」へ戻します`, to };
  }
  if (src!.routes.length || src!.kind === 'branch') {
    if (src!.routes.some((r) => r.to === dest)) return no('その行き先への分岐はもうあります');
    if (!relink(m, () => { src!.next = null; src!.routes.push({ key: `choice${src!.routes.length + 1}`, to: dest }); })) return no(LOOP);
    return { changed: true, message: `${src!.label}：分岐を1本足しました。右で選択肢の名前を決めてください`, to: dest };
  }
  if (!relink(m, () => { src!.next = dest; })) return no(LOOP);
  return { changed: true, message: `${src!.label} → ${nameOf(m, dest)}`, to: dest };
}

/** ケーブルの先のプラグを to のコンセントへ差し直す */
export function replug(m: PipeModel, w: Wire, to: string): PlugResult {
  if (w.kind === 'start') return no('始まりから出るケーブルは、1 番の段へ自動でつながります');
  if (to === w.to) return { changed: false, message: '' };
  if (to === 'start') return no('始まりには差せません');
  if (to !== END && !stageOf(m, to) && !frameById(m, to)) return no('差す先が見つかりません');
  const toFrame = frameById(m, to);
  if (toFrame && membersOf(m, toFrame).length === 0) return no('中に段のない枠には差せません');
  const owner = w.owner ?? w.from, s = stageOf(m, owner), f = frameById(m, owner);

  if (w.kind === 'return') {
    if (!s) return { changed: false, message: '' };
    if (frameOf(m, s) && to !== s.id) return no('並列の枠の中の段は、自分をやり直すだけです');
    if (to === s.id) {
      relink(m, () => { s.onFail = null; s.check.on = true; });
      return { changed: true, message: `${s.label}：判定に通らなければ、自分をやり直します`, to };
    }
    if (toFrame) return no('差し戻しは、枠ではなく段へ差してください');
    if (to === END || isBelow(m, s.id, to)) return no('差し戻しは、上にある段へだけ差せます');
    if (!relink(m, () => { s.onFail = to; s.check.on = true; })) return no(LOOP);
    return { changed: true, message: `${s.label}：判定に通らなければ「${nameOf(m, to)}」へ戻します`, to };
  }

  // 次の段・分岐：枠の中の段へ差したら、その枠へつなぐ
  const target = stageOf(m, to), tf = target ? frameOf(m, target) : null, dest = tf ? tf.id : to;
  if (dest === w.to) return { changed: false, message: '' };
  if (dest === owner || !isBelow(m, owner, dest)) return no('次の段や分岐のケーブルは、下にある段へだけ差せます（前の段へ戻すときは、判定の差し戻しにします）');
  if (w.kind === 'route' && s) {
    const r = s.routes.find((x) => x.key === w.label && x.to === w.to);
    if (!r) return { changed: false, message: '' };
    if (s.routes.some((x) => x !== r && x.to === dest)) return no('その行き先への分岐はもうあります');
    if (!relink(m, () => { r.to = dest; })) return no(LOOP);
    return { changed: true, message: `${s.label}：分岐「${r.key}」→ ${nameOf(m, dest)}`, to: dest };
  }
  if (!s && !f) return { changed: false, message: '' };
  if (!relink(m, () => { if (s) s.next = dest; else f!.next = dest; })) return no(LOOP);
  return { changed: true, message: `${nameOf(m, owner)} → ${nameOf(m, dest)}`, to: dest };
}

/** ケーブルの先のプラグを抜く（つなぎを外す。差し戻しは判定を残し、その段をやり直すにする） */
export function unplug(m: PipeModel, w: Wire): PlugResult {
  if (w.kind === 'start') return no('始まりから出るケーブルは、1 番の段へ自動でつながります');
  const owner = w.owner ?? w.from, s = stageOf(m, owner), f = frameById(m, owner);
  if (w.kind === 'route' && s) s.routes = s.routes.filter((r) => !(r.key === w.label && r.to === w.to));
  else if (w.kind === 'next' && s) s.next = null;
  else if (w.kind === 'next' && f) f.next = null;
  else if (w.kind === 'return' && s) { s.onFail = null; return { changed: true, message: `${s.label}：差し戻しを外し、この段をやり直すにしました` }; }
  else return { changed: false, message: '' };
  return { changed: true, message: `${nameOf(m, owner)} のプラグを抜きました` };
}

/**
 * つながっていない段 id を、次の段のケーブル（A → B）の間に挟んで A → X → B にする。
 * X は A の真下に置く。場所が足りなければ、B と、B より下にあるもの（段・枠・終わり）を同じだけ下へずらす。
 */
export function insertBetween(m: PipeModel, w: Wire, id: string): PlugResult {
  if (w.kind !== 'next') return no('間に挟めるのは、次の段のケーブル（青）だけです');
  const x = stageOf(m, id);
  if (!x) return no('挟む段が見つかりません');
  const owner = w.owner ?? w.from;
  if (id === owner || id === w.to) return no('ケーブルの両端の段は挟めません');
  if (frameOf(m, x)) return no('並列の枠の中の段は挟めません');
  if (!isLoose(m, id)) return no('挟めるのは、どことも、つながっていない段だけです');
  const s = stageOf(m, owner), f = frameById(m, owner);
  if (!s && !f) return { changed: false, message: '' };
  const up10 = (v: number): number => Math.ceil(v / 10) * 10;
  const a = blockRect(m, owner), b = blockRect(m, w.to), z = blockRect(m, id), under = 60;
  x.x = Math.round((a.x + a.w / 2 - z.w / 2) / 10) * 10;
  x.y = up10(a.y + a.h + (s?.review ? 90 : under));
  // 置く場所と重なるものと B のうち、いちばん上にあるものから下を、足りない分だけずらす（枠の中の段は、枠と一緒に動かす）
  const need: Rect = { x: x.x - 20, y: x.y, w: z.w + 40, h: z.h + under };
  const units = [...m.stages.filter((t) => t !== x && t !== s && !frameOf(m, t)).map((t) => ({ y: t.y, rect: blockRect(m, t.id), items: [t as { y: number }] })),
    ...m.frames.filter((t) => t !== f).map((t) => ({ y: t.y, rect: blockRect(m, t.id), items: [t as { y: number }, ...membersOf(m, t)] })),
    { y: m.end.y, rect: blockRect(m, END), items: [m.end as { y: number }] }];
  const hit = (r: Rect): boolean => r.x < need.x + need.w && r.x + r.w > need.x && r.y < need.y + need.h && r.y + r.h > need.y;
  const from = Math.min(...[b, ...units.map((u) => u.rect).filter(hit)].map((r) => r.y).filter((y) => y >= a.y + a.h));
  const shift = Number.isFinite(from) ? up10(Math.max(0, need.y + need.h - from)) : 0;
  if (shift > 0) for (const u of units) if (u.y >= from) for (const it of u.items) it.y += shift;
  if (s) s.next = id;
  else f!.next = id;
  x.next = w.to;
  settleOrder(m);
  return { changed: true, message: `「${x.label}」を ${nameOf(m, owner)} と ${nameOf(m, w.to)} の間に挟みました`, to: id };
}
