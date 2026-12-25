// テストの補助（D0109）：縦の流れの作業台のテストが使う見本。ファイルは作らない（文字列と、メモリの中の形だけ）
import { TERMINAL_SIZE, blockSize, newPipe, newStage, pipeFromFiles } from '../domain/pipeModel.ts';
import type { BlockKind, PipeModel, Rect, StageModel } from '../domain/pipeModel.ts';
import type { Point } from '../domain/pipeModel.ts';

export function stage(id: string, kind: BlockKind, x: number, y: number, over: Partial<StageModel> = {}): StageModel {
  return { ...newStage(id, kind, id), x, y, ...over };
}

/** 段が 7 つの見本：仕分け → 調査 → 並列（図 2 つ）→ 検証（図へ戻す）と、仕分け → 仕様 → 審査（仕様へ戻す）、どちらでもなければ終わり */
export const SEVEN_TOML = `[pipe]
kind = "linear"
label = "依頼に合わせて図か仕様"
[[stages]]
name = "triage"
label = "依頼の仕分け"
output = "01.md"
prompt = "x"
[stages.routes]
"図" = "survey"
"仕様" = "spec"
"どちらでもない" = "end"
[[stages]]
name = "survey"
label = "ソースの調査"
output = "02.md"
prompt = "x"
review = true
[stages.check]
verdict = true
[[stages]]
name = "flow"
label = "フロー図"
output = "03.md"
access = "docs"
docs_dir = "d"
group = "g"
prompt = "x"
[[stages]]
name = "seq"
label = "シーケンス図"
output = "04.md"
access = "docs"
docs_dir = "d"
group = "g"
prompt = "x"
[[stages]]
name = "verify"
label = "図とソースの突き合わせ"
output = "05.md"
next = "end"
prompt = "x"
[stages.check]
verdict = true
on_fail = "flow"
[[stages]]
name = "spec"
label = "仕様の突き合わせ"
output = "06.md"
web = ["example.com"]
prompt = "x"
[[stages]]
name = "judge"
label = "ルーブリックの審査"
output = "07.md"
prompt = "x"
[stages.check]
command = "true"
on_fail = "spec"
`;
export const seven = (): PipeModel => pipeFromFiles('seven', SEVEN_TOML, {}, null);
export const byName = (m: PipeModel, n: string): StageModel => m.stages.find((s) => s.name === n)!;
export const names = (list: readonly StageModel[]): string[] => list.map((s) => s.name);

/** a → b → c → 終わり。縦に 1 列（手で置いた位置） */
export function chain(): PipeModel {
  const m = newPipe('chain');
  m.stages = [
    stage('a', 'research', 100, 200, { next: 'b' }),
    stage('b', 'research', 100, 400, { next: 'c' }),
    stage('c', 'research', 100, 600, { next: 'end' }),
  ];
  m.start = { x: 150, y: 40 };
  m.end = { x: 150, y: 800 };
  return m;
}

export const rectOf = (s: StageModel): Rect => ({ x: s.x, y: s.y, ...blockSize(s.kind) });
export const centerX = (r: Rect): number => r.x + r.w / 2;
export const termRect = (p: Point): Rect => ({ x: p.x, y: p.y, ...TERMINAL_SIZE });
export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 点の列（折れ線）が、四角の内側を通るか */
export function passes(points: readonly Point[], r: Rect): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let k = 0; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
      if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
    }
  }
  return false;
}
