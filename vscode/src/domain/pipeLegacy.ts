// 前の版の作業台が残した形（左から右）を、縦の流れに引き取る（D0109）。純粋な関数だけ。
// 前の版は、順番を左右の位置で決めていた。順番と枠の中身を位置から読み取ってから、縦に並べ直す。位置そのものは引き継がない。
import { arrange } from './pipeModel.ts';
import type { BlockKind, FrameModel, PipeModel, StageModel } from './pipeModel.ts';

/** 前の版のブロックの大きさ（枠に入っているかは、段の中心で決めていた） */
const SIZES: Record<BlockKind, { w: number; h: number }> = {
  research: { w: 214, h: 84 }, agent: { w: 214, h: 84 }, docs: { w: 214, h: 92 }, tests: { w: 214, h: 84 },
  code: { w: 214, h: 84 }, verify: { w: 226, h: 84 }, branch: { w: 196, h: 128 }, outside: { w: 226, h: 84 },
};

/** 保存した版（履歴・下書き）から読んだ形を、縦の流れにする。もう縦の形なら、そのまま返す */
export function downward(m: PipeModel): PipeModel {
  if (m.flow === 'down') return m;
  const owner = new Map<string, FrameModel>();
  for (const s of m.stages) {
    const z = SIZES[s.kind] ?? SIZES.research, cx = s.x + z.w / 2, cy = s.y + z.h / 2;
    const f = m.frames.find((x) => cx > x.x && cx < x.x + x.w && cy > x.y && cy < x.y + x.h);
    if (f) owner.set(s.id, f);
  }
  // 左から右。枠の中の段は枠の位置で、上から下
  const key = (s: StageModel): [number, number, string, number] => {
    const f = owner.get(s.id);
    return f ? [f.x, 0, f.id, s.y] : [s.x, 1, '', s.y];
  };
  m.stages = [...m.stages].sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i]! < kb[i]! ? -1 : 1;
    return 0;
  });
  return arrange(m, owner, m.stages);
}
