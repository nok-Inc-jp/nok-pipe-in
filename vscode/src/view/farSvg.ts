// 俯瞰（引いたとき）の図の SVG（文字列、純粋。D0110）。形と位置は domain の farMap が決める。
// 外から来た文字は escapeHtml を通す。style 属性は書かない（パネルの CSP が捨てるため、太さは CSS の変数で受ける）。
import { KIND_LABEL } from '../domain/pipeModel.ts';
import type { FarMap, FarWire } from '../domain/pipeFar.ts';
import { roundedPath } from '../domain/pipeWires.ts';
import type { Point, Rect } from '../domain/pipeModel.ts';
import { TOKEN, tokenInner } from './blockShape.ts';
import { escapeHtml as esc } from './escape.ts';
import { plugSvg, socketSvg } from './plugSvg.ts';

const n1 = (v: number): number => Math.round(v * 10) / 10 + 0;
const rect = (cls: string, r: Rect, rx: number, more = ''): string => `<rect class="${cls}" x="${n1(r.x)}" y="${n1(r.y)}" width="${n1(r.w)}" height="${n1(r.h)}" rx="${rx}"${more}/>`;
/** 四角の真ん中に字を置いた札 */
const tag = (cls: string, r: Rect, text: string): string => `<g class="far-tag ${cls}">${rect('bg', r, r.h / 2)}<text x="${n1(r.x + r.w / 2)}" y="${n1(r.y + r.h / 2 + 4.6)}" text-anchor="middle">${esc(text)}</text></g>`;
/** 差し戻しの矢じり（最後の区間の向き） */
function arrow(points: readonly Point[]): string {
  const b = points.at(-1)!, a = points.at(-2)!, len = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const back = { x: b.x - u.x * 9, y: b.y - u.y * 9 };
  return `<path class="far-arrow" d="M${n1(b.x)} ${n1(b.y)}L${n1(back.x - u.y * 5)} ${n1(back.y + u.x * 5)}L${n1(back.x + u.y * 5)} ${n1(back.y - u.x * 5)}Z"/>`;
}
/** 1 つの種類のケーブル。縁を先にまとめて描くので、寄り添ったケーブルは 1 本の太い線に見える */
function cables(kind: FarWire['kind'], all: readonly FarWire[]): string {
  const own = all.filter((w) => w.kind === kind).map((w) => ({ w, d: roundedPath(w.points, kind === 'return' ? 8 : 20) }));
  return (kind === 'return' ? '' : own.map(({ d }) => `<path class="cable-out ${kind}" d="${d}"/>`).join(''))
    + own.map(({ w, d }) => `<path class="wire ${kind}" d="${d}"/>${kind === 'return' ? arrow(w.points) : ''}`).join('');
}

/** picked は選んでいる段の id */
export function farSvg(f: FarMap, picked: readonly string[]): string {
  const bands = f.bands.map((b, i) => rect('band', b.box, 16, ` data-band="${i}"`)).join('');
  const frames = f.frames.map((x) => rect('far-frame', x.box, 16)).join('');
  // 差し戻しを先に描き、進むケーブルを上に重ねる
  const wires = [...new Set(f.wires.map((w) => w.kind))].sort((a, b) => Number(b === 'return') - Number(a === 'return')).map((k) => cables(k, f.wires)).join('');
  const terms = f.terms.map((t) => `<g class="far-term">${rect('bg', t.box, t.box.h / 2)}<text class="nm" x="${n1(t.box.x + t.box.w / 2)}" y="${n1(t.box.y + t.box.h / 2 + 5.4)}" text-anchor="middle">${t.id === 'start' ? '始まり' : '終わり'}</text></g>`).join('');
  const stations = f.stations.map((s) => {
    const { box, name } = s, x = name.align === 'left' ? name.box.x : name.align === 'right' ? name.box.x + name.box.w : name.box.x + name.box.w / 2;
    const text = name.lines.map((l, i) => `<text class="nm" x="${n1(x)}" y="${n1(name.box.y + i * 18 + 14)}" text-anchor="${name.align === 'left' ? 'start' : name.align === 'right' ? 'end' : 'middle'}">${esc(l)}</text>`).join('');
    return `<g class="far-st${picked.includes(s.id) ? ' sel' : ''}" data-far="${esc(s.id)}" role="button" tabindex="0" aria-label="${esc(s.label)}（${KIND_LABEL[s.kind]}）"><title>${esc(s.label)}</title>${rect('hit', s.hit, 4)}`
      + `<g transform="translate(${n1(box.x)} ${n1(box.y)}) scale(${(box.w / TOKEN.w).toFixed(4)} ${(box.h / TOKEN.h).toFixed(4)})">${tokenInner(s.kind)}</g>${text}</g>`;
  }).join('');
  // 行き先の入口だけ、プラグとコンセントを残す（引ききったときは、場所が無いので出さない）
  const plugs = f.scale < 0.83 ? '' : f.bands.map((b) => {
    const w = f.wires.find((x) => x.kind === 'route' && Math.abs(x.points.at(-1)!.x - (b.tag.x - 14)) < 24 && x.points.at(-1)!.y > b.box.y && x.points.at(-1)!.y < b.box.y + 90);
    return w ? `<g transform="translate(${n1(w.points.at(-1)!.x)} ${n1(b.box.y - 5)}) scale(.8)">${plugSvg(0, 0, 90, 'route', 'in')}${socketSvg(0, 0, 90, true)}</g>` : '';
  }).join('');
  const names = f.bands.map((b, i) => `<g class="band-tag" data-band="${i}" role="button" tabindex="0" aria-label="${esc(b.name)}へ寄る">${rect('bg', b.tag, b.tag.h / 2)}`
    + `<text class="band-name" x="${n1(b.tag.x + b.tag.w / 2)}" y="${n1(b.tag.y + b.tag.h / 2 + 7)}" text-anchor="middle">${esc(b.name)}</text></g>`).join('');
  const tags = f.wires.map((w) => (w.tag ? tag('route', { x: w.tag.at.x - w.tag.w / 2, y: w.tag.at.y - 11, w: w.tag.w, h: 22 }, w.tag.text) : '')).join('')
    + f.stations.map((s) => (s.review ? tag('review', s.review, '確認') : '')).join('') + f.frames.map((x) => tag('par', x.tag, '同時に')).join('');
  return bands + frames + wires + terms + stations + plugs + tags + names;
}
