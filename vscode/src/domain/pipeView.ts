// 図のどこを、どの倍率で見せるか（D0109）。縦に長いパイプでも字が読める大きさで開く。純粋な関数だけ。
import { END } from './pipeModel.ts';
import type { PipeModel, Rect } from './pipeModel.ts';
import { blockRect } from './pipeWires.ts';
import type { Wire } from './pipeWires.ts';

/** 図の座標 p は、画面の p × z ＋ (x, y) に出る */
export interface View { x: number; y: number; z: number }
interface Size { w: number; h: number }

/** 面の縁との余白 */
const PAD = 14;
/** 全体を見せてよい、いちばん小さい倍率。これより縮めると、カードの字（16px と 14px）が読みにくい */
export const READABLE = 0.8;
/** 「全体を見る」で縮める下限 */
const SMALLEST = 0.3;

/** ブロック・枠・ケーブルがすべて入る四角（枠の札は、上に 12px はみ出す） */
export function boundsOf(m: PipeModel, wires: readonly Wire[]): Rect {
  const rects = [...m.stages.map((s) => blockRect(m, s.id)), blockRect(m, 'start'), blockRect(m, END), ...m.frames.map((f) => ({ x: f.x, y: f.y - 12, w: f.w, h: f.h + 12 }))];
  const points = wires.flatMap((w) => w.points);
  const xs = [...rects.flatMap((r) => [r.x, r.x + r.w]), ...points.map((p) => p.x)], ys = [...rects.flatMap((r) => [r.y, r.y + r.h]), ...points.map((p) => p.y)];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** 横は真ん中、縦は上から（読み始める所を、いつも同じ高さにする） */
const placed = (b: Rect, a: Size, z: number): View => ({ x: a.w / 2 - (b.x + b.w / 2) * z, y: PAD - b.y * z, z });
const scaleFor = (b: Rect, a: Size): number => Math.min(1, (a.w - 2 * PAD) / b.w, (a.h - 2 * PAD) / b.h);

/** 全体を面に入れる（「全体を見る」）。100% より大きくはしない */
export function fitView(b: Rect, a: Size): View {
  return placed(b, a, Math.max(SMALLEST, scaleFor(b, a)));
}

/** 開いたとき・並べ直したときの見せ方：全体が読める大きさで入るなら全体、入らないなら 100% で「始まり」を上に出す */
export function openView(b: Rect, start: Rect, a: Size): View {
  if (scaleFor(b, a) >= READABLE) return fitView(b, a);
  // 横に入るなら図を真ん中に。入らないなら「始まり」の列を真ん中に寄せる（図の端より外の空きは見せない）
  const middle = b.w + 2 * PAD <= a.w ? a.w / 2 - (b.x + b.w / 2)
    : Math.max(a.w - PAD - b.x - b.w, Math.min(PAD - b.x, a.w / 2 - (start.x + start.w / 2)));
  return { x: middle, y: PAD + 10 - start.y, z: 1 };
}

/** 四角 r が面に入るまで、倍率を変えずに動かす。もう入っているなら、そのまま（置いたブロックが見えない所にあるとき） */
export function reveal(v: View, r: Rect, a: Size): View {
  const shift = (from: number, size: number, room: number): number => (from < PAD ? PAD - from : from + size > room - PAD ? Math.max(PAD - from, room - PAD - from - size) : 0);
  return { x: v.x + shift(r.x * v.z + v.x, r.w * v.z, a.w), y: v.y + shift(r.y * v.z + v.y, r.h * v.z, a.h), z: v.z };
}
