// D0102 の印を取り除いて、前の（D0102 より前の）形に戻す補助。前に測った SHA-256 の指紋が、D0102 の印のほかは 1 文字も変わっていないことを確かめるために使う。
// 取り除くもの：図の data-motion・玉（line.train）・光の面（rect.glow）・表示のバー（とそれを包む div.diagram-bars）。
// 戻すもの：動いている段へ入る線は、前は点の流れ（class="edge is-flowing"。止まっているかもの印の属性もその線が持っていた。D0021-AC-54）だった。玉に替わったので、玉のある線を前の形に戻す。
// 確認待ちの節へ入る玉（動いている段が無い図）は、前は何も無かったので、玉を取り除くだけ。

/** 1 つの svg.flow の中を前の形に戻す。 */
function restoreSvg(svg: string): string {
  const train = /<line class="train" data-train="[^"]*" pathLength="100"((?: data-quiet="[^"]*" data-stale-after="[^"]*")?) (x1="[^"]*" y1="[^"]*" x2="[^"]*" y2="[^"]*")\/>/.exec(svg);
  let out = svg.replace(/ data-motion="train"/, '').replace(/<rect class="glow"[^>]*\/>/g, '');
  if (train === null) return out;
  out = out.replace(train[0], '');
  const running = /class="node[^"]*\bis-running\b/.test(svg);
  if (!running) return out;
  const stale = train[1] ?? '';
  const at = train[2] ?? '';
  const now = `<line class="edge" ${at} marker-end="url(#mk-edge)"/>`;
  const before = `<line class="edge is-flowing"${stale} ${at} marker-end="url(#mk-edge)"/>`;
  return out.replace(now, before);
}

/** D0102 の印を取り除き、前の形に戻した文字を返す。 */
export function withoutD0102Marks(html: string): string {
  return html
    .replace(/<div class="diagram-bars"><div class="display-bar"[^>]*>(?:(?!<\/div>)[\s\S])*<\/div>(<div class="zoom-bar"[^>]*>(?:(?!<\/div>)[\s\S])*<\/div>)<\/div>/g, '$1')
    .replace(/<svg class="flow"[\s\S]*?<\/svg>/g, (svg) => restoreSvg(svg));
}
