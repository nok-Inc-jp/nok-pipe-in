// 作業台のモデル：パイプ（pipe.toml・prompts/・layout.json）と、路線図の上のブロック・枠・つなぎの行き来。
// 純粋な関数だけ（ファイル・vscode に触れない）。検査の決まりは pipe-in-gen check（pipe_in/pipe/definition.py）に合わせる。
import { TomlError, parseToml } from './toml.ts';
import type { TomlTable, TomlValue } from './toml.ts';

export type BlockKind = 'research' | 'agent' | 'docs' | 'tests' | 'code' | 'verify' | 'branch' | 'outside';
export const BLOCK_KINDS: readonly BlockKind[] = ['research', 'agent', 'docs', 'tests', 'code', 'verify', 'branch', 'outside'];
/** 棚・メニューに出すブロックの種類の名前 */
export const KIND_LABEL: Record<BlockKind, string> = {
  research: '調べる', agent: '任せる', docs: '文書と図', tests: 'テスト', code: 'コード', verify: '確かめる', branch: '仕分け', outside: '外を見る',
};
export type Access = 'read' | 'docs' | 'tests' | 'code';
export type InputMode = 'required' | 'optional' | 'none';

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** judge は [stages.check.judge] の表をそのまま持つ（表示・編集はしない。知らないキーも残して書き戻す。古い形で無いときは null と同じ） */
export interface CheckModel { on: boolean; verdict: boolean; command: string; maxRetries: number; judge?: TomlTable | null }
export interface RouteModel { key: string; to: string }
export interface AgentModel { name: string; description: string; prompt: string; tools: string[]; model: string }
export interface McpServerModel { name: string; type: 'stdio' | 'http' | 'sse'; command: string; args: string[]; url: string }

/** 段（ブロック）。つなぎ先（next・routes の to・onFail）は段の id、枠の id、または 'end'。 */
export interface StageModel {
  id: string;
  kind: BlockKind;
  name: string;
  label: string;
  output: string;
  access: Access;
  docsDir: string;
  writes: string[];
  bash: boolean;
  review: boolean;
  model: string;
  maxTurns: number;
  maxBudget: number | null;
  prompt: string;
  refs: string[];
  web: 'off' | 'domains' | 'all';
  domains: string[];
  mcp: string[];
  check: CheckModel;
  /** 判定に通らないときに戻す段の id（null は自分をやり直す） */
  onFail: string | null;
  next: string | null;
  routes: RouteModel[];
  permissionMode: string;
  thinking: number | null;
  fallbackModel: string;
  systemAppend: string;
  addDirs: string[];
  agents: AgentModel[];
  mcpServers: McpServerModel[];
  x: number;
  y: number;
}

/** 並列の枠。中に置いた段が同じ group になる。 */
export interface FrameModel { id: string; name: string; x: number; y: number; w: number; h: number; next: string | null }

export interface PipeModel {
  name: string;
  label: string;
  description: string;
  input: InputMode;
  maxSteps: number;
  stages: StageModel[];
  frames: FrameModel[];
  start: Point;
  end: Point;
  /** 位置の向きの印。'down' は上から下（D0109）。前の版が残した形（左から右）には無い（domain/pipeLegacy.ts が並べ直す） */
  flow?: 'down';
}

export class PipeLoadError extends Error {}

export const END = 'end';
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const RESERVED = new Set(['logs', 'end']);
const PERMISSION_MODES = ['default', 'acceptEdits', 'plan'];
const MCP_RE = /^mcp__[A-Za-z0-9][A-Za-z0-9_.-]*?__(\*|[A-Za-z0-9][A-Za-z0-9_.-]*)$/;
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const READ_ONLY_TOOLS = ['Read', 'Glob', 'Grep', 'Skill', 'ToolSearch', 'TodoWrite', 'StructuredOutput'];
const EDIT_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const REFS_HEADING = '\n\n## 先に読むファイル\n\n';

// ---- 大きさ ------------------------------------------------------------------

// 幅は 20 の倍数：中心も 10 の倍数にそろい、10 ずつ動かしたときに、上下の段がまっすぐつながる
const SIZES: Record<BlockKind, { w: number; h: number }> = {
  research: { w: 220, h: 64 },
  agent: { w: 240, h: 64 },
  docs: { w: 200, h: 72 },
  tests: { w: 240, h: 64 },
  code: { w: 220, h: 64 },
  verify: { w: 260, h: 64 },
  branch: { w: 260, h: 104 },
  outside: { w: 240, h: 64 },
};
export const TERMINAL_SIZE = { w: 120, h: 36 };
/** ブロックの外形（フローチャートの形） */
export type ShapeName = 'process' | 'predefined' | 'document' | 'subroutine' | 'chamfer' | 'hexagon' | 'diamond' | 'parallelogram' | 'terminal';
const SHAPES: Record<BlockKind, ShapeName> = {
  research: 'process', agent: 'predefined', docs: 'document', tests: 'subroutine', code: 'chamfer', verify: 'hexagon', branch: 'diamond', outside: 'parallelogram',
};
export const blockShape = (kind: BlockKind): ShapeName => SHAPES[kind];
export const blockSize = (kind: BlockKind): { w: number; h: number } => SIZES[kind] ?? SIZES.research;

export const isPipeName = (name: string): boolean => NAME_RE.test(name) && !RESERVED.has(name);

// ---- 並びと枠 ----------------------------------------------------------------

/** 段の中心が入っている枠（なければ null） */
export function frameOf(m: PipeModel, s: StageModel): FrameModel | null {
  const z = blockSize(s.kind), cx = s.x + z.w / 2, cy = s.y + z.h / 2;
  return m.frames.find((f) => cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.h) ?? null;
}

/**
 * pipe.toml に書く順番：stages の並びそのもの（位置では決めない。D0109）。同じ枠の段は、最初の段の所にまとめる。
 * つなぎを変えたあとに並びを決め直すのは domain/pipeOrder.ts の settleOrder。
 */
export function orderStages(m: PipeModel): StageModel[] {
  const inFrame = new Map(m.stages.map((s) => [s, frameOf(m, s)?.id ?? null]));
  const out: StageModel[] = [], done = new Set<string>();
  for (const s of m.stages) {
    const f = inFrame.get(s) ?? null;
    if (f === null) out.push(s);
    else if (!done.has(f)) { done.add(f); out.push(...m.stages.filter((x) => inFrame.get(x) === f)); }
  }
  return out;
}

export const membersOf = (m: PipeModel, f: FrameModel): StageModel[] => orderStages(m).filter((s) => frameOf(m, s) === f);

/** つなぎ先の id を、pipe.toml の段の名前にする（枠はその最初の段） */
export function targetName(m: PipeModel, id: string | null): string {
  if (!id || id === END) return END;
  const f = m.frames.find((x) => x.id === id);
  if (f) return membersOf(m, f)[0]?.name ?? END;
  return m.stages.find((s) => s.id === id)?.name ?? END;
}

/**
 * 新しいブロックを置く場所：狙った点を中心に、ほかのブロック・枠・始まりと終わりから 60 離れた空きを近い順に探す
 * （縦はプラグとコンセント、横は差し戻しのケーブルが通る分）。
 * 押して置いたブロックが重なったり、うっかり並列の枠に入ったりしないように（ドラッグで置くときは使わない）。
 */
export function freeSpot(m: PipeModel, size: { w: number; h: number }, at: Point): Point {
  const gap = 60, step = 20, snap = (v: number): number => Math.round(v / 10) * 10;
  const taken: Rect[] = [
    ...m.stages.map((s) => ({ x: s.x, y: s.y, ...blockSize(s.kind) })),
    ...m.frames.map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h })),
    { x: m.start.x, y: m.start.y, ...TERMINAL_SIZE },
    { x: m.end.x, y: m.end.y, ...TERMINAL_SIZE },
  ];
  const free = (x: number, y: number): boolean =>
    taken.every((r) => x + size.w + gap <= r.x || r.x + r.w + gap <= x || y + size.h + gap <= r.y || r.y + r.h + gap <= y);
  const x0 = snap(at.x - snap(size.w / 2)), y0 = snap(at.y - snap(size.h / 2));
  for (let k = 0; k <= 200; k++) {
    const ring: Point[] = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) if (Math.max(Math.abs(i), Math.abs(j)) === k) ring.push({ x: x0 + i * step, y: y0 + j * step });
    ring.sort((a, b) => Math.hypot(a.x - x0, a.y - y0) - Math.hypot(b.x - x0, b.y - y0));
    const hit = ring.find((p) => free(p.x, p.y));
    if (hit) return hit;
  }
  return { x: x0, y: y0 };
}

// ---- 新しいパイプ・段 ----------------------------------------------------------

export function newPipe(name: string): PipeModel {
  return { name, label: name, description: '', input: 'optional', maxSteps: 50, stages: [], frames: [], start: { x: 200, y: 20 }, end: { x: 200, y: 260 }, flow: 'down' };
}

export function newStage(id: string, kind: BlockKind, name: string): StageModel {
  const access: Access = kind === 'docs' ? 'docs' : kind === 'tests' ? 'tests' : kind === 'code' ? 'code' : 'read';
  return {
    id, kind, name, label: name, output: `${name}.md`, access, docsDir: kind === 'docs' ? 'docs' : '', writes: [], bash: false, review: false,
    model: '', maxTurns: 100, maxBudget: null, prompt: '', refs: [], web: kind === 'outside' ? 'domains' : 'off', domains: [], mcp: [],
    check: { on: kind === 'verify', verdict: true, command: '', maxRetries: 2, judge: null }, onFail: null, next: null, routes: [],
    permissionMode: '', thinking: null, fallbackModel: '', systemAppend: '', addDirs: [],
    agents: kind === 'agent' ? [{ name: 'helper', description: '', prompt: '', tools: ['Read', 'Grep', 'Glob'], model: '' }] : [],
    mcpServers: [], x: 0, y: 0,
  };
}

// ---- 読み込み：pipe.toml・prompts/・layout.json → モデル -----------------------------

const str = (v: TomlValue | undefined): string => (typeof v === 'string' ? v : '');
const strList = (v: TomlValue | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const num = (v: TomlValue | undefined): number | null => (typeof v === 'number' ? v : null);
const isTable = (v: TomlValue | undefined): v is TomlTable => typeof v === 'object' && v !== null && !Array.isArray(v);
const table = (v: TomlValue | undefined): TomlTable => (isTable(v) ? v : {});

function splitRefs(text: string): { prompt: string; refs: string[] } {
  const body = text.replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const i = body.indexOf(REFS_HEADING);
  if (i < 0) return { prompt: body, refs: [] };
  const refs = body.slice(i + REFS_HEADING.length).split('\n').map((l) => /^- `(.+)`$/.exec(l.trim())?.[1]).filter((x): x is string => !!x);
  return { prompt: body.slice(0, i), refs };
}

function inferKind(s: StageModel): BlockKind {
  if (s.routes.length) return 'branch';
  if (s.check.on && s.check.verdict) return 'verify';
  if (s.agents.length) return 'agent';
  if (s.web !== 'off' || s.mcp.length || s.mcpServers.length) return 'outside';
  if (s.access === 'docs') return 'docs';
  if (s.access === 'tests') return 'tests';
  if (s.access === 'code') return 'code';
  return 'research';
}

interface Places {
  stages?: Record<string, { x?: number; y?: number }>;
  frames?: Record<string, { x?: number; y?: number; w?: number; h?: number }>;
  start?: Point;
  end?: Point;
}
/**
 * layout.json。縦の位置は down に書く。前の版はいちばん上の stages の x・y を「左から右の位置」と読むので、そこには種類だけを書く
 * （前の版で開くと、順番も種類もそのままで、自動で並べた形になる。D0109）。
 */
interface Layout {
  stages?: Record<string, { kind?: string }>;
  down?: Places;
}

export function pipeFromFiles(name: string, tomlText: string, files: Record<string, string>, layoutJson: string | null): PipeModel {
  let doc: TomlTable;
  try {
    doc = parseToml(tomlText);
  } catch (e) {
    throw new PipeLoadError(`pipe.toml を読めません：${e instanceof TomlError ? e.message : String(e)}`);
  }
  const p = table(doc.pipe);
  if (str(p.kind) === 'dev') throw new PipeLoadError('開発フローのパイプ（kind = "dev"）は、段が pipe-in に組み込みのため、作業台では開けません');
  const m = newPipe(name);
  m.label = str(p.label) || name;
  m.description = str(p.description);
  const input = str(p.input);
  m.input = input === 'required' || input === 'none' ? input : 'optional';
  m.maxSteps = num(p.max_steps) ?? 50;

  const raws = Array.isArray(doc.stages) ? doc.stages.map(table) : [];
  const groupOf: (string | null)[] = [];
  const pending: { routes: [string, string][]; next: string | null; onFail: string | null }[] = [];
  raws.forEach((raw, i) => {
    const sname = str(raw.name);
    const s = newStage(`s${i + 1}`, 'research', sname);
    s.label = str(raw.label) || sname;
    s.output = str(raw.output);
    const access = str(raw.access);
    s.access = access === 'docs' || access === 'tests' || access === 'code' ? access : 'read';
    s.docsDir = str(raw.docs_dir);
    s.writes = strList(raw.writes);
    s.bash = raw.bash === true;
    s.review = raw.review === true;
    s.model = str(raw.model);
    s.maxTurns = num(raw.max_turns) ?? 100;
    s.maxBudget = num(raw.max_budget_usd);
    if (raw.web === true) s.web = 'all';
    else if (Array.isArray(raw.web)) { s.web = 'domains'; s.domains = strList(raw.web); }
    else s.web = 'off';
    s.mcp = strList(raw.mcp);
    s.permissionMode = str(raw.permission_mode);
    s.thinking = num(raw.max_thinking_tokens);
    s.fallbackModel = str(raw.fallback_model);
    s.systemAppend = str(raw.system_append);
    s.addDirs = strList(raw.add_dirs);
    s.agents = Object.entries(table(raw.agents)).map(([an, av]) => {
      const a = table(av);
      return { name: an, description: str(a.description), prompt: str(a.prompt), tools: strList(a.tools), model: str(a.model) };
    });
    s.mcpServers = Object.entries(table(raw.mcp_servers)).map(([mn, mv]) => {
      const t = table(mv), type = str(t.type);
      return { name: mn, type: type === 'http' || type === 'sse' ? type : 'stdio', command: str(t.command), args: strList(t.args), url: str(t.url) };
    });
    const check = table(raw.check);
    s.check = { on: raw.check !== undefined, verdict: check.verdict === true, command: str(check.command), maxRetries: num(check.max_retries) ?? 2,
      judge: check.judge !== undefined && isTable(check.judge) ? (JSON.parse(JSON.stringify(check.judge)) as TomlTable) : null };
    const pf = str(raw.prompt_file);
    if (pf) {
      if (!/^prompts\/[^/\\]+\.md$/.test(pf) || pf.includes('..')) throw new PipeLoadError(`段「${sname}」の指示ファイル ${pf} は、prompts/ の下の .md にしてください`);
      const text = files[pf];
      if (text !== undefined) Object.assign(s, splitRefs(text));
    } else {
      Object.assign(s, splitRefs(str(raw.prompt)));
    }
    groupOf.push(str(raw.group) || null);
    pending.push({
      routes: Object.entries(table(raw.routes)).map(([k, v]) => [k, str(v)] as [string, string]),
      next: typeof raw.next === 'string' ? raw.next : null,
      onFail: str(check.on_fail) || null,
    });
    m.stages.push(s);
  });

  // 枠：同じ group の段のまとまり
  const frameByGroup = new Map<string, FrameModel>();
  groupOf.forEach((g) => { if (g && !frameByGroup.has(g)) frameByGroup.set(g, { id: `f:${g}`, name: g, x: 0, y: 0, w: 0, h: 0, next: null }); });
  m.frames = [...frameByGroup.values()];
  const idOfName = (n: string): string => {
    if (n === END) return END;
    const i = m.stages.findIndex((s) => s.name === n);
    if (i < 0) return END;
    const g = groupOf[i];
    if (g && groupOf.indexOf(g) === i) return frameByGroup.get(g)!.id; // 枠の最初の段へ入る＝枠へ
    return m.stages[i]!.id;
  };
  const natural = (i: number): string => (i + 1 < m.stages.length ? idOfName(m.stages[i + 1]!.name) : END);
  m.stages.forEach((s, i) => {
    const pend = pending[i]!, g = groupOf[i];
    if (pend.onFail) s.onFail = m.stages.find((x) => x.name === pend.onFail)?.id ?? null;
    if (g) return; // 枠の中の段は、つなぎを持たない（枠から出る）
    if (pend.routes.length) s.routes = pend.routes.map(([key, to]) => ({ key, to: idOfName(to) }));
    else s.next = pend.next !== null ? idOfName(pend.next) : natural(i);
  });
  for (const [g, f] of frameByGroup) {
    let last = -1;
    groupOf.forEach((x, i) => { if (x === g) last = i; });
    f.next = natural(last);
  }
  m.stages.forEach((s) => { s.kind = inferKind(s); });

  // 位置：layout.json に縦の位置があればそれを、なければ（前の版の横の位置しか無いときも）自動で並べる
  const layout = readLayout(layoutJson);
  applyKinds(m, layout);
  const owner = new Map<string, FrameModel>();
  m.stages.forEach((s, i) => { const g = groupOf[i]; if (g) owner.set(s.id, frameByGroup.get(g)!); });
  arrange(m, owner, m.stages);
  if (layout.down) {
    applyPlaces(m, layout.down);
    // 枠に入っているかと、枠の中の左右は位置で決まる。外で pipe.toml が書き換わって位置と食い違うときは、pipe.toml のほうに合わせて並べ直す
    const swapped = m.frames.some((f) => membersOf(m, f).some((s, i, all) => i > 0 && all[i - 1]!.x > s.x));
    if (swapped || m.stages.some((s) => frameOf(m, s) !== (owner.get(s.id) ?? null))) arrange(m, owner, m.stages);
  }
  return m;
}

function readLayout(layoutJson: string | null): Layout {
  if (!layoutJson) return {};
  try {
    const v: unknown = JSON.parse(layoutJson);
    return typeof v === 'object' && v !== null ? (v as Layout) : {};
  } catch {
    return {}; // 読めなければ、自動で並べる
  }
}

function applyKinds(m: PipeModel, layout: Layout): void {
  for (const s of m.stages) {
    const kind = layout.stages?.[s.name]?.kind;
    if (typeof kind === 'string' && (BLOCK_KINDS as readonly string[]).includes(kind)) s.kind = kind as BlockKind;
  }
}

function applyPlaces(m: PipeModel, p: Places): void {
  for (const s of m.stages) {
    const l = p.stages?.[s.name];
    if (l && typeof l.x === 'number' && typeof l.y === 'number') { s.x = l.x; s.y = l.y; }
  }
  for (const f of m.frames) {
    const l = p.frames?.[f.name];
    if (l && [l.x, l.y, l.w, l.h].every((v) => typeof v === 'number')) Object.assign(f, { x: l.x, y: l.y, w: l.w, h: l.h });
  }
  if (p.start && typeof p.start.x === 'number') m.start = { x: p.start.x, y: p.start.y };
  if (p.end && typeof p.end.x === 'number') m.end = { x: p.end.x, y: p.end.y };
}

// ---- 自動で並べる：上から下へ。分岐の先は右の列へ ---------------------------------------

/** 段どうしの縦の間。プラグ・コンセントと、ケーブルが横へ曲がる分。人の確認の札が付くケーブルは長く、「終わり」の上は何本も集まるので広く */
const ROW_GAP = 62, REVIEW_GAP = 90, END_GAP = 76;
/** 列の間。差し戻しのケーブルが 4 本まで通る */
const COL_GAP = 90;
/** 並列の枠の中の余白と、中の段どうしの間 */
export const FRAME_PAD = { top: 28, side: 20, bottom: 22, gap: 20 };
/** 「始まり」の上の縁と、いちばん左の列の中心 */
const TOP = 20, CENTER = 260;

/** 並べる単位：枠の外の段か、並列の枠 */
interface Row { id: string; w: number; h: number; stages: StageModel[]; frame: FrameModel | null }

/** ord の順に並べる。owner は段 → 入れる枠（位置からは決めない） */
export function arrange(m: PipeModel, owner: Map<string, FrameModel>, ord: readonly StageModel[]): PipeModel {
  const rows: Row[] = [], rowOf = new Map<string, Row>();
  for (const s of ord) {
    const f = owner.get(s.id) ?? null, found = f ? rowOf.get(f.id) : undefined;
    const row = found ?? { id: f ? f.id : s.id, ...blockSize(s.kind), stages: [], frame: f };
    if (!found) { rows.push(row); rowOf.set(row.id, row); }
    rowOf.set(s.id, row);
    row.stages.push(s);
  }
  for (const r of rows) {
    if (!r.frame) continue;
    const zs = r.stages.map((s) => blockSize(s.kind));
    r.w = zs.reduce((n, z) => n + z.w, 0) + FRAME_PAD.gap * (zs.length - 1) + FRAME_PAD.side * 2;
    r.h = Math.max(...zs.map((z) => z.h)) + FRAME_PAD.top + FRAME_PAD.bottom;
  }
  /** 出るつなぎの先（分岐は書いた順。k が列のずれ） */
  const outs = (r: Row): string[] => (r.frame ? [r.frame.next] : r.stages[0]!.routes.length ? r.stages[0]!.routes.map((x) => x.to) : [r.stages[0]!.next]).filter((x): x is string => !!x);

  // 列：分岐の 1 本目は同じ列、2 本目からは右へ 1 つずつ。どこからも来ない段は、前の段と同じ列
  const col = new Map<Row, number>();
  rows.forEach((r, i) => {
    if (!col.has(r)) col.set(r, i ? col.get(rows[i - 1]!)! : 0);
    outs(r).forEach((id, k) => { const t = rowOf.get(id); if (t && t !== r && !col.has(t)) col.set(t, col.get(r)! + k); });
  });
  const widths: number[] = [];
  for (const [r, c] of col) widths[c] = Math.max(widths[c] ?? 0, r.w);
  const centers: number[] = [];
  for (let c = 0; c < widths.length; c++) centers[c] = c === 0 ? CENTER : centers[c - 1]! + (widths[c - 1] ?? 0) / 2 + COL_GAP + (widths[c] ?? 0) / 2;

  // 行：来る段（と、同じ列の前の段）のすぐ下
  const gapUnder = (r: Row): number => (!r.frame && r.stages[0]!.review ? REVIEW_GAP : ROW_GAP);
  const top = new Map<Row, number>(), floor = new Map<number, number>();
  const startBottom = TOP + TERMINAL_SIZE.h;
  let lowest = startBottom;
  for (const r of rows) {
    const c = col.get(r)!;
    const from = rows.filter((x) => top.has(x) && outs(x).some((id) => rowOf.get(id) === r)).map((x) => top.get(x)! + x.h + gapUnder(x));
    const y = Math.max(startBottom + ROW_GAP, floor.get(c) ?? 0, ...from);
    top.set(r, y);
    floor.set(c, y + r.h + gapUnder(r));
    lowest = Math.max(lowest, y + r.h);
    const x = centers[c]! - r.w / 2;
    if (!r.frame) Object.assign(r.stages[0]!, { x, y });
    else {
      Object.assign(r.frame, { x, y, w: r.w, h: r.h });
      let left = x + FRAME_PAD.side;
      for (const s of r.stages) { s.x = left; s.y = y + FRAME_PAD.top; left += blockSize(s.kind).w + FRAME_PAD.gap; }
    }
  }
  m.start = { x: CENTER - TERMINAL_SIZE.w / 2, y: TOP };
  m.end = { x: CENTER - TERMINAL_SIZE.w / 2, y: lowest + END_GAP };
  m.flow = 'down';
  return m;
}

/** 今の順番と枠のまま、ブロックを並べ直す */
export function autoLayout(m: PipeModel): PipeModel {
  const ord = orderStages(m), owner = new Map<string, FrameModel>();
  for (const s of ord) { const f = frameOf(m, s); if (f) owner.set(s.id, f); }
  return arrange(m, owner, ord);
}

// ---- 書き出し：モデル → pipe.toml・prompts/・layout.json ------------------------------

const q = (v: string): string => JSON.stringify(v);
const key = (k: string): string => (/^[A-Za-z0-9_-]+$/.test(k) ? k : q(k));
export const promptPath = (s: StageModel, i: number): string => `prompts/${String(i + 1).padStart(2, '0')}_${s.name}.md`;
export const promptFileText = (s: StageModel): string =>
  s.prompt.trim() + (s.refs.length ? `${REFS_HEADING}${s.refs.map((r) => `- \`${r}\``).join('\n')}` : '') + '\n';

const scalarOrList = (v: TomlValue): string => (Array.isArray(v) ? `[${v.map(scalarOrList).join(', ')}]` : typeof v === 'string' ? q(v) : String(v));
const isTableArray = (v: TomlValue): v is TomlTable[] => Array.isArray(v) && v.length > 0 && v.every(isTable);

/** 読んだ表を、読んだ順のまま書き出す（スカラー・値の配列 → 入れ子の表 → 表の配列）。審査（judge）を知らないまま守るための汎用の書き出し */
function judgeLines(path: string, t: TomlTable): string[] {
  const L: string[] = [`[${path}]`];
  const entries = Object.entries(t);
  for (const [k, v] of entries) if (!isTable(v) && !isTableArray(v)) L.push(`${key(k)} = ${scalarOrList(v)}`);
  for (const [k, v] of entries) if (isTable(v)) L.push(...judgeLines(`${path}.${key(k)}`, v));
  for (const [k, v] of entries) {
    if (!isTableArray(v)) continue;
    for (const item of v) L.push(...judgeLines(`${path}.${key(k)}`, item).map((l, i) => (i === 0 ? `[${l}]` : l)));
  }
  return L;
}

export function toToml(m: PipeModel): string {
  const ord = orderStages(m), L: string[] = [];
  L.push('# パイプ作業台で作った定義。各段への指示は prompts/ のファイル、ブロックの位置は layout.json です。', '', '[pipe]', 'kind = "linear"', `label = ${q(m.label)}`);
  if (m.description) L.push(`description = ${q(m.description)}`);
  L.push(`input = ${q(m.input)}`);
  if (m.maxSteps !== 50) L.push(`max_steps = ${m.maxSteps}`);
  ord.forEach((s, i) => {
    const f = frameOf(m, s), after = ord[i + 1];
    L.push('', '[[stages]]', `name = ${q(s.name)}`, `label = ${q(s.label)}`, `output = ${q(s.output)}`, `access = ${q(s.access)}`);
    if (s.access === 'docs' && s.docsDir) L.push(`docs_dir = ${q(s.docsDir)}`);
    if (s.access !== 'read' && s.writes.length) L.push(`writes = [${s.writes.map(q).join(', ')}]`);
    if (s.bash) L.push('bash = true');
    if (s.review && !f) L.push('review = true');
    if (f) L.push(`group = ${q(f.name)}`);
    if (!f && !s.routes.length) {
      const to = targetName(m, s.next), naturalName = after ? after.name : END;
      if (to !== naturalName) L.push(`next = ${q(to)}`);
    }
    if (s.model) L.push(`model = ${q(s.model)}`);
    if (s.maxTurns !== 100) L.push(`max_turns = ${s.maxTurns}`);
    if (s.maxBudget !== null) L.push(`max_budget_usd = ${s.maxBudget}`);
    if (s.web === 'all') L.push('web = true');
    if (s.web === 'domains' && s.domains.length) L.push(`web = [${s.domains.map(q).join(', ')}]`);
    if (s.mcp.length) L.push(`mcp = [${s.mcp.map(q).join(', ')}]`);
    if (s.permissionMode) L.push(`permission_mode = ${q(s.permissionMode)}`);
    if (s.thinking !== null) L.push(`max_thinking_tokens = ${s.thinking}`);
    if (s.fallbackModel) L.push(`fallback_model = ${q(s.fallbackModel)}`);
    if (s.systemAppend.trim()) L.push(`system_append = ${q(s.systemAppend.trim())}`);
    if (s.addDirs.length) L.push(`add_dirs = [${s.addDirs.map(q).join(', ')}]`);
    L.push(`prompt_file = ${q(promptPath(s, i))}`);
    if (s.check.on) {
      L.push('[stages.check]');
      if (s.check.verdict) L.push('verdict = true');
      if (s.check.command) L.push(`command = ${q(s.check.command)}`);
      if (s.onFail && s.onFail !== s.id) L.push(`on_fail = ${q(targetName(m, s.onFail))}`);
      L.push(`max_retries = ${s.check.maxRetries}`);
      if (s.check.judge) L.push(...judgeLines('stages.check.judge', s.check.judge));
    }
    if (s.routes.length && !f) {
      L.push('[stages.routes]');
      s.routes.forEach((r) => L.push(`${key(r.key)} = ${q(targetName(m, r.to))}`));
    }
    for (const a of s.agents) {
      L.push(`[stages.agents.${key(a.name)}]`, `description = ${q(a.description)}`, `prompt = ${q(a.prompt)}`);
      if (a.tools.length) L.push(`tools = [${a.tools.map(q).join(', ')}]`);
      if (a.model) L.push(`model = ${q(a.model)}`);
    }
    for (const srv of s.mcpServers) {
      L.push(`[stages.mcp_servers.${key(srv.name)}]`, `type = ${q(srv.type)}`);
      if (srv.type === 'stdio') {
        L.push(`command = ${q(srv.command)}`);
        if (srv.args.length) L.push(`args = [${srv.args.map(q).join(', ')}]`);
      } else L.push(`url = ${q(srv.url)}`);
    }
  });
  return L.join('\n') + '\n';
}

export function toLayout(m: PipeModel): string {
  const kinds: Record<string, { kind: BlockKind }> = {}, places: Required<Places> = { stages: {}, frames: {}, start: m.start, end: m.end };
  for (const s of orderStages(m)) {
    kinds[s.name] = { kind: s.kind };
    places.stages[s.name] = { x: s.x, y: s.y };
  }
  for (const f of m.frames) places.frames[f.name] = { x: f.x, y: f.y, w: f.w, h: f.h };
  return JSON.stringify({ stages: kinds, down: places } satisfies Layout, null, 2) + '\n';
}

/** パイプのフォルダに書くファイル（相対パス → 中身）。README は含めない（無いときだけ app が作る） */
export function pipeFiles(m: PipeModel): Record<string, string> {
  const files: Record<string, string> = { 'pipe.toml': toToml(m), 'layout.json': toLayout(m) };
  orderStages(m).forEach((s, i) => { files[promptPath(s, i)] = promptFileText(s); });
  return files;
}

// ---- 検査 ------------------------------------------------------------------

/** 本体が書くファイル名（pipe_in/pipe/definition.py の RESERVED_OUTPUTS の写し。output には使えない） */
const RESERVED_OUTPUTS = new Set(['00_input.md', '99_summary.md', 'state.json', 'reply.json']);

/**
 * check の command に書けない語と理由（pipe_in/engine/guard.py の DANGEROUS_BASH の写し）。
 * 守る側は本体の guard で、ここは作業台で先に知らせるための表示用。語の境界は JS の ASCII で、Python の Unicode より厳しい側。
 */
const DANGEROUS_COMMANDS: [RegExp, string][] = [
  [/\bgit\s+push\b/, 'git push はパイプラインの外で人が行ってください'],
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard は禁止です'],
  [/\bgit\s+clean\s+-\w*f/, 'git clean -f は禁止です'],
  [/\bgit\s+(checkout|switch)\b/, 'ブランチの切り替えはパイプラインの外で行ってください'],
  [/\brm\s+(-\w*[rR]\w*|--recursive)\b/, '再帰的な削除は禁止です'],
  [/\bsudo\b/, 'sudo は禁止です'],
  [/\b(curl|wget|ssh|scp|rsync|nc)\b/, '外部への通信コマンドは禁止です'],
  [/\b(npm|pnpm|yarn|cargo)\s+publish\b|\btwine\s+upload\b/, 'パッケージの公開は禁止です'],
  [/\bchmod\s+-R\b|\bchown\b/, '権限の一括変更は禁止です'],
];

const JUDGE_KEYS = ['threshold', 'criteria', 'must'];
const JUDGE_ITEM_KEYS = ['name', 'description'];

/** 審査（check.judge）の検査。pipe_in/pipe/definition.py の _load_judge・_load_judge_items・_check_judge と同じ決まり */
function judgeErrors(j: TomlTable): string[] {
  const errors: string[] = [];
  for (const k of Object.keys(j)) if (!JUDGE_KEYS.includes(k)) errors.push(`check.judge に知らないキー「${k}」があります（${JUDGE_KEYS.join(' / ')} だけ）`);
  const th = j.threshold === undefined ? 0.7 : j.threshold;
  if (typeof th !== 'number') errors.push('check.judge の threshold は数（0 以上 1 以下）で書いてください');
  else if (!(th >= 0 && th <= 1)) errors.push('check.judge の threshold は 0 以上 1 以下で書いてください');
  const items = (key: 'criteria' | 'must'): { name: string }[] => {
    const raw = j[key];
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || !raw.every(isTable)) {
      errors.push(`check.judge の ${key} は [[stages.check.judge.${key}]] の表の並びで書いてください`);
      return [];
    }
    return raw.map((x, n) => {
      const at = `check.judge の ${key} の ${n + 1} つ目`;
      for (const k of Object.keys(x)) if (!JUDGE_ITEM_KEYS.includes(k)) errors.push(`${at}に知らないキー「${k}」があります（${JUDGE_ITEM_KEYS.join(' / ')} だけ）`);
      if (typeof x.name !== 'string') errors.push(`${at}には name（文字列）が要ります`);
      if (typeof x.description !== 'string') errors.push(`${at}には description（文字列）が要ります`);
      return { name: typeof x.name === 'string' ? x.name : '' };
    });
  };
  const criteria = items('criteria'), must = items('must');
  if (!criteria.length) errors.push('check.judge の criteria（採点の項目）が1つも書かれていません');
  for (const [key, list] of [['criteria', criteria], ['must', must]] as const) {
    const seen = new Set<string>();
    for (const it of list) {
      if (!it.name.trim()) errors.push(`check.judge の ${key} に、name が空の項目があります`);
      else if (seen.has(it.name)) errors.push(`check.judge の ${key} の名前「${it.name}」が重複しています`);
      seen.add(it.name);
    }
  }
  return errors;
}

function stageTools(s: StageModel): string[] {
  const tools = [...READ_ONLY_TOOLS, ...EDIT_TOOLS];
  if (s.bash) tools.push('Bash');
  if (s.web === 'all') tools.push('WebFetch', 'WebSearch');
  else if (s.web === 'domains' && s.domains.length) tools.push('WebFetch');
  return tools;
}

/** 段が、並びの中で離れている並列の枠（pipe.toml の同じ group が続いていないもの） */
function splitFrames(m: PipeModel): FrameModel[] {
  return m.frames.filter((f) => {
    const at = m.stages.flatMap((s, i) => (frameOf(m, s) === f ? [i] : []));
    return at.length > 0 && at[at.length - 1]! - at[0]! >= at.length;
  });
}

export function validatePipe(m: PipeModel): { errors: string[] } {
  // 離れた枠があるときは、まとめずに pipe.toml の並びのまま検査する（まとめると、書いていないつなぎの誤りまで出るため）
  const split = splitFrames(m), ord = split.length ? m.stages : orderStages(m);
  const errors = split.map((f) => `並列の枠「${f.name}」の段は続けて並べてください`), names = new Set<string>(), outs = new Set<string>();
  const pos = (id: string | null): number => ord.findIndex((s) => s.id === id);
  const firstOf = (id: string): string | null => {
    const f = m.frames.find((x) => x.id === id);
    return f ? membersOf(m, f)[0]?.id ?? null : id;
  };
  if (!isPipeName(m.name)) errors.push(`パイプの名前「${m.name}」は使えません（英小文字・数字・- だけ。logs・end は不可）`);
  if (!ord.length) errors.push('段がありません。左の棚からブロックを置いてください');
  if (!(m.maxSteps >= 1)) errors.push('max_steps は 1 以上の整数で書いてください');
  ord.forEach((s, i) => {
    const at = `${String(i + 1).padStart(2, '0')} ${s.label}：`, f = frameOf(m, s);
    if (!isPipeName(s.name)) errors.push(at + 'name は英小文字・数字・- で書いてください（logs・end は不可）');
    else if (names.has(s.name)) errors.push(at + `段の名前「${s.name}」が重複しています`);
    names.add(s.name);
    if (!s.output || /[\\/]/.test(s.output) || s.output.startsWith('.')) errors.push(at + '成果物はファイル名だけを書いてください（例: 01_survey.md）');
    else if (RESERVED_OUTPUTS.has(s.output)) errors.push(at + `output に「${s.output}」は使えません（本体が書くファイルです）`);
    else if (outs.has(s.output)) errors.push(at + `成果物「${s.output}」が重複しています`);
    outs.add(s.output);
    if (!s.prompt.trim()) errors.push(at + '頼むこと（指示）が空です');
    if (s.access === 'docs' && !s.docsDir) errors.push(at + '文書のフォルダ（docs_dir）が要ります');
    if (s.access === 'docs' && s.docsDir && (s.docsDir.startsWith('/') || s.docsDir.startsWith('\\') || /^[A-Za-z]:/.test(s.docsDir) || s.docsDir.split('/').includes('..'))) errors.push(at + `docs_dir「${s.docsDir}」はプロジェクトの外を指しています`);
    else if (s.access !== 'docs' && s.docsDir) errors.push(at + 'docs_dir は access = "docs" のときだけ書けます');
    if (s.access === 'read' && s.writes.length) errors.push(at + 'access = "read" の段には writes を書けません（成果物のほかは書けない型です）');
    s.writes.forEach((g) => { if (!g || g.startsWith('/') || g.startsWith('\\') || /^[A-Za-z]:/.test(g) || g.split('/').includes('..')) errors.push(at + `writes の「${g}」は、プロジェクトの中の相対パスで書いてください`); });
    if (s.check.on && !s.check.verdict && !s.check.command && !s.check.judge) errors.push(at + '検証には、判定・確認用のコマンド・審査のどれかが要ります');
    if (s.check.on && s.check.judge) judgeErrors(s.check.judge).forEach((e) => errors.push(at + e));
    if (s.check.on && s.check.command) {
      const hit = DANGEROUS_COMMANDS.find(([re]) => re.test(s.check.command));
      if (hit) errors.push(at + `check の command は使えません：${hit[1]}`);
    }
    if (s.maxBudget !== null && !(Number.isFinite(s.maxBudget) && s.maxBudget > 0)) errors.push(at + `max_budget_usd は 0 より大きい数で書いてください（単位はドル。例: max_budget_usd = 1.0）。今の値: ${s.maxBudget}`);
    if (s.check.on && !(s.check.maxRetries >= 0)) errors.push(at + 'check の max_retries は 0 以上の整数で書いてください');
    if (s.onFail && s.onFail !== s.id) {
      const j = pos(s.onFail);
      if (j < 0 || j > i) errors.push(at + '差し戻しの先は、番号が自分より前の段にしてください');
      if (f) errors.push(at + '並列の枠の中の段は、自分だけをやり直せます（差し戻しの先を外してください）');
    }
    s.mcp.forEach((x) => { if (!MCP_RE.test(x)) errors.push(at + `MCP の道具「${x}」は mcp__<サーバー>__<ツール> の形で書いてください`); });
    if (s.web === 'domains') s.domains.forEach((d) => { if (!DOMAIN_RE.test(d)) errors.push(at + `ドメイン「${d}」は名前だけで書いてください（例: docs.python.org）`); });
    if (f) {
      if (s.review) errors.push(at + '並列の枠の中では、人の確認は取れません');
      if (s.routes.length || s.next) errors.push(at + '並列の枠の中の段からはつなげません。枠の下のプラグを差してください');
    } else {
      const keys = new Set<string>();
      s.routes.forEach((r) => {
        if (!r.key) errors.push(at + '分岐の選択肢に名前がありません');
        else if (keys.has(r.key)) errors.push(at + `分岐の選択肢「${r.key}」が重複しています`);
        keys.add(r.key);
      });
      const targets = s.routes.length ? s.routes.map((r) => r.to) : s.next ? [s.next] : [];
      targets.forEach((t) => {
        if (t === END) return;
        const j = pos(firstOf(t));
        if (j >= 0 && j <= i) errors.push(at + '前の段へ進むつなぎがあります。戻すなら、確かめるブロックの差し戻しにしてください');
      });
      if (!s.routes.length && !s.next && ord[i + 1]) errors.push(at + 'つなぎがありません（ここで終わるなら「終わり」へ差してください）');
    }
    if (s.kind === 'branch' && !s.routes.length) errors.push(at + '仕分けのブロックに、分岐がありません（下のプラグを行き先に差してください）');
    // Agent SDK の設定（pipe_in/pipe/definition.py の _check_sdk と同じ決まり）
    if (s.permissionMode && !PERMISSION_MODES.includes(s.permissionMode)) errors.push(at + `permission_mode「${s.permissionMode}」は使えません（${PERMISSION_MODES.join(' / ')} のどれか）`);
    if (s.thinking !== null && !(s.thinking >= 1)) errors.push(at + 'max_thinking_tokens は 1 以上の整数で書いてください');
    s.addDirs.forEach((d) => { if (!d || d.startsWith('/') || d.startsWith('\\') || /^[A-Za-z]:/.test(d)) errors.push(at + `add_dirs の「${d}」は、プロジェクトからの相対パスで書いてください`); });
    const allowed = new Set(stageTools(s));
    s.agents.forEach((a) => {
      if (!NAME_RE.test(a.name)) errors.push(at + `サブエージェントの名前「${a.name}」は、英小文字・数字・- で書いてください`);
      if (!a.description.trim()) errors.push(at + `サブエージェント「${a.name}」の description（いつ任せるか）がありません`);
      if (!a.prompt.trim()) errors.push(at + `サブエージェント「${a.name}」の prompt（指示）がありません`);
      a.tools.forEach((t) => {
        if (['Task', 'Agent', 'PowerShell'].includes(t)) errors.push(at + `サブエージェント「${a.name}」に ${t} は持たせられません`);
        else if (!allowed.has(t) && !(t.startsWith('mcp__') && s.mcp.some((x) => x === t || (x.endsWith('__*') && t.startsWith(x.slice(0, -1)))))) errors.push(at + `サブエージェント「${a.name}」の道具 ${t} は、この段で使えない道具です`);
      });
    });
    s.mcpServers.forEach((srv) => {
      if (!srv.name) errors.push(at + 'MCP サーバーに名前がありません');
      else if (!NAME_RE.test(srv.name.replace(/_/g, '-'))) errors.push(at + `MCP サーバーの名前「${srv.name}」は、英小文字・数字・- で書いてください`);
      if (srv.type === 'stdio' && !srv.command) errors.push(at + `MCP サーバー「${srv.name}」（stdio）には command が要ります`);
      if (srv.type !== 'stdio' && !srv.url) errors.push(at + `MCP サーバー「${srv.name}」（${srv.type}）には url が要ります`);
      if (!s.mcp.length) errors.push(at + `MCP サーバー「${srv.name}」の道具が mcp にありません（mcp__${srv.name}__<道具> を書いてください）`);
    });
  });
  for (const fr of m.frames) {
    const ms = membersOf(m, fr);
    if (!ms.length) { errors.push(`並列の枠「${fr.name}」が空です。段を枠の中に置いてください`); continue; }
    const last = ord.indexOf(ms[ms.length - 1]!), after = ord[last + 1];
    const to = targetName(m, fr.next);
    if (!fr.next && after) errors.push(`並列の枠「${fr.name}」のあとにつなぎがありません`);
    else if (fr.next && to !== (after ? after.name : END)) errors.push(`並列の枠「${fr.name}」からは、番号ですぐ次の段へしか進めません`);
  }
  return { errors };
}

/** パネルから来たモデルの形を確かめる（中身の正しさは validatePipe） */
export function isPipeModel(v: unknown): v is PipeModel {
  if (typeof v !== 'object' || v === null) return false;
  const m = v as Record<string, unknown>;
  const point = (p: unknown): boolean => typeof p === 'object' && p !== null && typeof (p as Point).x === 'number' && typeof (p as Point).y === 'number';
  return typeof m.name === 'string' && typeof m.label === 'string' && Array.isArray(m.stages) && Array.isArray(m.frames)
    && point(m.start) && point(m.end)
    && m.stages.every((s) => typeof s === 'object' && s !== null && typeof (s as StageModel).id === 'string' && typeof (s as StageModel).name === 'string'
      && typeof (s as StageModel).prompt === 'string' && typeof (s as StageModel).check === 'object' && Array.isArray((s as StageModel).routes))
    && m.frames.every((f) => typeof f === 'object' && f !== null && typeof (f as FrameModel).id === 'string' && typeof (f as FrameModel).name === 'string');
}
