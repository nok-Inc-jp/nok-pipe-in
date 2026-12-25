// ブロックの形（フローチャートの外形）とアイコンの SVG（純粋）。作業台のカード・棚・俯瞰の駅が同じ絵を使う（D0110）。
import { blockShape } from '../domain/pipeModel.ts';
import type { BlockKind, ShapeName } from '../domain/pipeModel.ts';

/** 形ごとの、中の字までの余白（上・右・下・左） */
export const INSET: Record<ShapeName, [number, number, number, number]> = {
  process: [8, 8, 8, 14], predefined: [8, 14, 8, 16], document: [6, 8, 20, 14], subroutine: [8, 16, 8, 20], chamfer: [8, 12, 8, 16],
  hexagon: [8, 14, 8, 24], diamond: [25, 38, 25, 38], parallelogram: [8, 14, 8, 28], terminal: [4, 14, 4, 14],
};
export function shapePath(shape: ShapeName, w: number, h: number): { outer: string; inner?: string } {
  switch (shape) {
    case 'predefined': return { outer: `M0 0H${w}V${h}H0Z`, inner: `M6 6H${w - 6}V${h - 6}H6Z` };
    case 'document': return { outer: `M0 0H${w}V${h - 12}Q${w * 0.75} ${h - 26} ${w / 2} ${h - 12}T0 ${h - 12}Z` };
    case 'subroutine': return { outer: `M0 0H${w}V${h}H0Z`, inner: `M10 0V${h}M${w - 10} 0V${h}` };
    case 'chamfer': return { outer: `M14 0H${w - 14}L${w} 14V${h - 14}L${w - 14} ${h}H14L0 ${h - 14}V14Z` };
    case 'hexagon': return { outer: `M22 0H${w - 22}L${w} ${h / 2}L${w - 22} ${h}H22L0 ${h / 2}Z` };
    case 'diamond': return { outer: `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z` };
    case 'parallelogram': return { outer: `M20 0H${w}L${w - 20} ${h}H0Z` };
    case 'terminal': return { outer: `M${h / 2} 0H${w - h / 2}A${h / 2} ${h / 2} 0 0 1 ${w - h / 2} ${h}H${h / 2}A${h / 2} ${h / 2} 0 0 1 ${h / 2} 0Z` };
    default: return { outer: `M6 0H${w - 6}Q${w} 0 ${w} 6V${h - 6}Q${w} ${h} ${w - 6} ${h}H6Q0 ${h} 0 ${h - 6}V6Q0 0 6 0Z` };
  }
}
export function shapeSvg(shape: ShapeName, w: number, h: number, cls = 'shape'): string {
  const p = shapePath(shape, w, h);
  return `<svg class="${cls}" viewBox="-2 -2 ${w + 4} ${h + 4}" width="${w}" height="${h}" preserveAspectRatio="none"><path class="sh" d="${p.outer}"/>${p.inner ? `<path class="sh2" d="${p.inner}"/>` : ''}</svg>`;
}
export const ICON: Record<BlockKind | 'frame', string> = {
  research: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/></svg>',
  agent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M3 19c0-3 2.3-5 5-5s5 2 5 5M13.5 18c.3-2.2 1.6-3.6 3.3-3.6 1.9 0 3.2 1.5 3.2 3.6"/></svg>',
  docs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 19h4"/></svg>',
  tests: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12.5l3 3 5-6"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"/></svg>',
  verify: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  branch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="6" cy="6" r="2.3"/><circle cx="18" cy="6" r="2.3"/><circle cx="12" cy="19" r="2.3"/><path d="M12 16.7V13L6 8.3M12 13l6-4.7"/></svg>',
  outside: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.6 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.6-3.6-8.5s1-5.9 3.6-8.5z"/></svg>',
  frame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="16" rx="5"/><path d="M8 9.5h8M8 14.5h8"/></svg>',
};

/** 小さく見せるときの絵の大きさ（viewBox の中の座標）。細かい線がつぶれないように、形は大きく描いて縮める */
export const TOKEN = { w: 132, h: 90 };
/** 形の中にアイコンを置いた絵（svg の中身） */
export function tokenInner(kind: BlockKind): string {
  const { w, h } = TOKEN, p = shapePath(blockShape(kind), w, h);
  const icon = `<g class="tk k-${kind}" transform="translate(${w / 2 - 24} ${h / 2 - (kind === 'docs' ? 32 : 24)}) scale(2)">${ICON[kind].replace('<svg', '<svg width="24" height="24"')}</g>`;
  return `<path class="sh thick" d="${p.outer}"/>${p.inner ? `<path class="sh hollow" d="${p.inner}"/>` : ''}${icon}`;
}
/** 棚に並べる絵 */
export const tokenSvg = (kind: BlockKind): string => `<svg viewBox="-3 -3 ${TOKEN.w + 6} ${TOKEN.h + 6}">${tokenInner(kind)}</svg>`;
