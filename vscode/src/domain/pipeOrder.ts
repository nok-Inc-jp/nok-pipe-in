// 段の順番（番号・pipe.toml の並び）を、つなぎと今までの順番から決める（D0109）。純粋な関数だけ。
// 位置では決めない：縦の流れでは 2 つの列が同じ高さに並ぶので、少し動かしただけで pipe.toml の段が入れ替わってしまうため。
import { END, frameOf, orderStages } from './pipeModel.ts';
import type { PipeModel, StageModel } from './pipeModel.ts';

/** 順番を決める単位：枠の外の段か、並列の枠（中の段はひとまとまり） */
interface Unit { id: string; stages: StageModel[] }

/** 単位を、今の順番のまま、before（先に来る単位 → あとに来る単位）を守るように並べる。守れなければ（輪があれば）null */
function arrangeUnits(units: readonly Unit[], before: readonly (readonly [Unit, Unit])[]): Unit[] | null {
  const waits = new Map(units.map((u) => [u, new Set(before.filter(([a, b]) => b === u && a !== u).map(([a]) => a))]));
  const out: Unit[] = [], left = [...units];
  while (left.length) {
    const i = left.findIndex((u) => [...waits.get(u)!].every((a) => out.includes(a)));
    if (i < 0) return null;
    out.push(left.splice(i, 1)[0]!);
  }
  return out;
}

/**
 * m.stages を、つなぎが守れる順番のうち、今までの順番にいちばん近いものに並べ直す。
 * 次の段と分岐の先はあと、差し戻しの先は前、並列の枠の行き先は枠のすぐ次（終わりへ行く枠はいちばんうしろ）。
 * つなぎが輪になっていて決められなければ、何も変えずに false。sortFrames なら、枠の中の段を左から右の順にする（動かしたあと）。
 */
export function settleOrder(m: PipeModel, o: { sortFrames?: boolean } = {}): boolean {
  const units: Unit[] = [], unitOf = new Map<string, Unit>();
  for (const s of orderStages(m)) {
    const f = frameOf(m, s), known = f ? unitOf.get(f.id) : undefined;
    const u = known ?? { id: f ? f.id : s.id, stages: [] };
    if (!known) { units.push(u); unitOf.set(u.id, u); }
    unitOf.set(s.id, u);
    u.stages.push(s);
  }
  if (o.sortFrames) for (const u of units) u.stages.sort((a, b) => a.x - b.x); // 並べ替えは安定なので、同じ位置なら今の順
  const before: [Unit, Unit][] = [];
  const link = (a: string, b: string | null): void => { const x = unitOf.get(a), y = b === null ? undefined : unitOf.get(b); if (x && y && x !== y) before.push([x, y]); };
  for (const u of units) {
    const frame = m.frames.find((f) => f.id === u.id);
    if (frame) { link(frame.id, frame.next); continue; }
    const s = u.stages[0]!;
    if (s.routes.length) s.routes.forEach((r) => link(s.id, r.to));
    else link(s.id, s.next);
    if (s.check.on && s.onFail) link(s.onFail, s.id);
  }
  const free = arrangeUnits(units, before);
  if (free === null) return false;
  m.stages = (glued(m, units, unitOf, before) ?? free).flatMap((u) => u.stages);
  return true;
}

/** 並列の枠と、その行き先をくっつけて並べる（pipe.toml では、枠からは次に書いた段へしか進めないため）。くっつけられなければ null */
function glued(m: PipeModel, units: readonly Unit[], unitOf: ReadonlyMap<string, Unit>, before: readonly (readonly [Unit, Unit])[]): Unit[] | null {
  const after = new Map<Unit, Unit>(), taken = new Set<Unit>();
  let last: Unit | null = null;
  for (const f of m.frames) {
    const u = unitOf.get(f.id), t = f.next === null ? undefined : unitOf.get(f.next);
    if (!u) continue;
    if (f.next === END) last = u;
    else if (t && t !== u && !taken.has(t)) { after.set(u, t); taken.add(t); }
  }
  // くっつけたものを 1 つの単位と見なして、もう一度並べる
  const packs: { unit: Unit; parts: Unit[] }[] = [], packOf = new Map<Unit, Unit>();
  for (const u of units) {
    if (taken.has(u)) continue;
    const parts: Unit[] = [];
    for (let x: Unit | undefined = u; x && !parts.includes(x); x = after.get(x)) parts.push(x);
    const unit: Unit = { id: u.id, stages: parts.flatMap((p) => p.stages) };
    packs.push({ unit, parts });
    parts.forEach((p) => packOf.set(p, unit));
  }
  if (units.some((u) => !packOf.has(u))) return null;
  const packed = before.map(([a, b]) => [packOf.get(a)!, packOf.get(b)!] as const);
  const tail = last ? packOf.get(last)! : null;
  const rest = tail ? packs.filter((p) => p.unit !== tail).map((p) => [p.unit, tail] as const) : [];
  return arrangeUnits(packs.map((p) => p.unit), [...packed, ...rest]) ?? (tail ? arrangeUnits(packs.map((p) => p.unit), packed) : null);
}
