// 実行パネルの表示の値（D0102）：設定の値を読み替える parseRunMotion・parseRunRetry、既定、線を塗る量 fillRatio。
// domain/runDisplay.ts は、実装の段で入るまで、動的 import で読む（まだ無いことを理由に落ちる）。純粋：時計・vscode・node: を読まない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';

type Mod = Record<string, unknown>;
const load = (): Promise<Mod> => needModule<Mod>(import.meta.url, './runDisplay.ts');
const fn = <T extends (...args: never[]) => unknown>(mod: Mod, name: string): T => needFunction<T>(mod, name, 'domain/runDisplay.ts');

const BAD_VALUES: readonly (readonly [string, unknown])[] = [
  ['undefined', undefined],
  ['空の文字', ''],
  ['大文字の違い（Train）', 'Train'],
  ['大文字だけ（TRAIN）', 'TRAIN'],
  ['別の文字（blink）', 'blink'],
  ['前後に空白', ' train '],
  ['数（3）', 3],
  ['null', null],
  ['真偽', true],
  ['配列', ['train']],
  ['オブジェクト', { motion: 'train' }],
];

test('D0102-AC-02: 既定の表示は train・arrow', async () => {
  const mod = await load();
  assert.deepEqual(mod.DEFAULT_RUN_DISPLAY, { motion: 'train', retry: 'arrow' });
});

for (const [what, value] of BAD_VALUES) {
  test(`D0102-AC-02: 動きの設定に ${what} を渡すと、既定の train になる`, async () => {
    const parse = fn<(v: unknown) => string>(await load(), 'parseRunMotion');
    assert.equal(parse(value), 'train');
  });
  test(`D0102-AC-02: やり直しの設定に ${what} を渡すと、既定の arrow になる`, async () => {
    const parse = fn<(v: unknown) => string>(await load(), 'parseRunRetry');
    assert.equal(parse(value), 'arrow');
  });
}

for (const value of ['train', 'fill', 'none']) {
  test(`D0102-AC-02: 動きの設定の決まった値 ${value} は、そのまま返る`, async () => {
    const parse = fn<(v: unknown) => string>(await load(), 'parseRunMotion');
    assert.equal(parse(value), value);
  });
}
for (const value of ['arrow', 'heal']) {
  test(`D0102-AC-02: やり直しの設定の決まった値 ${value} は、そのまま返る`, async () => {
    const parse = fn<(v: unknown) => string>(await load(), 'parseRunRetry');
    assert.equal(parse(value), value);
  });
}

test('D0102-AC-02: 動きの設定にやり直しの値（heal）を、やり直しの設定に動きの値（fill）を渡しても、それぞれの既定になる', async () => {
  const mod = await load();
  assert.equal(fn<(v: unknown) => string>(mod, 'parseRunMotion')('heal'), 'train');
  assert.equal(fn<(v: unknown) => string>(mod, 'parseRunRetry')('fill'), 'arrow');
});

// ---- 塗る量 ----

const CONST: readonly (readonly [string, number])[] = [
  ['FILL_MIN', 0.04],
  ['FILL_MAX', 0.96],
  ['FILL_TAU_SEC', 180],
];
for (const [name, value] of CONST) {
  test(`D0102-AC-07: 塗る量の定数 ${name} は ${value}（曲線の定数はこの 1 か所だけ）`, async () => {
    assert.equal((await load())[name], value);
  });
}

test('D0102-AC-07: fillRatio は 0 秒でも少し塗り（0.04）、式 FILL_MIN + (FILL_MAX − FILL_MIN)(1 − e^(−秒/180)) に合う', async () => {
  const fillRatio = fn<(sec: number) => number>(await load(), 'fillRatio');
  assert.ok(Math.abs(fillRatio(0) - 0.04) < 1e-9, `0 秒: ${fillRatio(0)}`);
  for (const sec of [1, 60, 180, 600, 3600]) {
    const expected = 0.04 + 0.92 * (1 - Math.exp(-sec / 180));
    assert.ok(Math.abs(fillRatio(sec) - expected) < 1e-9, `${sec} 秒: ${fillRatio(sec)} と ${expected}`);
  }
});

test('D0102-AC-07: fillRatio は秒が増えるほど増え、いつまでも 0.96（FILL_MAX）に届かず、0 より大きい', async () => {
  const fillRatio = fn<(sec: number) => number>(await load(), 'fillRatio');
  let prev = 0;
  for (const sec of [0, 1, 10, 60, 180, 600, 1800, 7200]) {
    const r = fillRatio(sec);
    assert.ok(r > prev, `${sec} 秒で増える: ${prev} → ${r}`);
    assert.ok(r > 0 && r < 0.96, `${sec} 秒は 0 より大きく 0.96 より小さい: ${r}`);
    prev = r;
  }
  assert.ok(fillRatio(1e9) < 0.96 || fillRatio(1e9) <= 0.96, '大きな秒でも FILL_MAX を超えない');
});

test('D0102-AC-07: fillRatio は、負・NaN・無限大を 0 秒として読む（0.04 になる）', async () => {
  const fillRatio = fn<(sec: number) => number>(await load(), 'fillRatio');
  for (const bad of [-5, -1e9, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.ok(Math.abs(fillRatio(bad) - 0.04) < 1e-9, `${String(bad)}: ${fillRatio(bad)}`);
  }
});
