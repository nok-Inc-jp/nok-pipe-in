// 実行パネルの表示の設定（D0102）を入口が使う部分：設定の値 2 つから表示を作る readRunDisplay と、
// 設定の変更の知らせに当たるときだけ描き直す onDisplaySettingChange。app/runDisplay.ts・app/names.ts の新しい名前は、
// 実装の段で入るまで、動的 import（名前空間）で読む（まだ無いことを理由に落ちる）。vscode・node: を読まない（architectureDisplay.test.ts が見る）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import * as names from './names.ts';

type Mod = Record<string, unknown>;
const load = (): Promise<Mod> => needModule<Mod>(import.meta.url, './runDisplay.ts');
const MOTION_KEY = 'pipe-in.runMotion';
const RETRY_KEY = 'pipe-in.runRetry';

// ---- 設定の名前（app/names.ts） ----

const NAMES: readonly (readonly [string, string])[] = [
  ['SETTING_RUN_MOTION', 'runMotion'],
  ['SETTING_RUN_RETRY', 'runRetry'],
  ['OPEN_SETTINGS_COMMAND', 'workbench.action.openSettings'],
  ['DISPLAY_SETTINGS_QUERY', 'pipe-in.run'],
];
for (const [name, value] of NAMES) {
  test(`D0102-AC-03: app/names.ts の ${name} は「${value}」（前の版の名前は無い）`, () => {
    assert.equal((names as Record<string, unknown>)[name], value);
  });
}

// ---- readRunDisplay ----

test('D0102-AC-02: readRunDisplay は設定の値 2 つ（unknown）から { motion, retry } を作る。決まった値はそのまま', async () => {
  const read = needFunction<(m: unknown, r: unknown) => unknown>(await load(), 'readRunDisplay', 'app/runDisplay.ts');
  assert.deepEqual(read('fill', 'heal'), { motion: 'fill', retry: 'heal' });
  assert.deepEqual(read('none', 'arrow'), { motion: 'none', retry: 'arrow' });
});

test('D0102-AC-02: readRunDisplay は、合わない値（undefined・空・別の文字・文字でない・null）を、その設定だけ既定にする', async () => {
  const read = needFunction<(m: unknown, r: unknown) => unknown>(await load(), 'readRunDisplay', 'app/runDisplay.ts');
  assert.deepEqual(read(undefined, undefined), { motion: 'train', retry: 'arrow' });
  assert.deepEqual(read('Train', 'heal'), { motion: 'train', retry: 'heal' });
  assert.deepEqual(read('fill', 'blink'), { motion: 'fill', retry: 'arrow' });
  assert.deepEqual(read(3, null), { motion: 'train', retry: 'arrow' });
  assert.deepEqual(read('', ''), { motion: 'train', retry: 'arrow' });
});

// ---- onDisplaySettingChange ----

/** 変更の知らせの偽物：keys に入るキーだけが当たる。affects が呼ばれたキーも貯める。 */
function harness(keys: readonly string[]): { affects: (key: string) => boolean; asked: string[]; rerender: () => void; calls: () => number } {
  const asked: string[] = [];
  let count = 0;
  return {
    affects: (key) => {
      asked.push(key);
      return keys.includes(key);
    },
    asked,
    rerender: () => void (count += 1),
    calls: () => count,
  };
}
const change = async (): Promise<(a: (k: string) => boolean, r: () => void) => boolean> =>
  needFunction<(a: (k: string) => boolean, r: () => void) => boolean>(await load(), 'onDisplaySettingChange', 'app/runDisplay.ts');

test('D0102-AC-03: pipe-in.runMotion の変更で、描き直しが 1 回呼ばれ、true を返す', async () => {
  const on = await change();
  const h = harness([MOTION_KEY]);
  assert.equal(on(h.affects, h.rerender), true);
  assert.equal(h.calls(), 1);
});

test('D0102-AC-03: pipe-in.runRetry の変更で、描き直しが 1 回呼ばれ、true を返す', async () => {
  const on = await change();
  const h = harness([RETRY_KEY]);
  assert.equal(on(h.affects, h.rerender), true);
  assert.equal(h.calls(), 1);
});

test('D0102-AC-03: 2 つの設定が一度に変わっても、描き直しは 1 回だけ', async () => {
  const on = await change();
  const h = harness([MOTION_KEY, RETRY_KEY]);
  assert.equal(on(h.affects, h.rerender), true);
  assert.equal(h.calls(), 1);
});

test('D0102-AC-03: ほかの設定の変更（pipe-in.staleAfterMinutes・pipe-in.workDir・ほかの拡張）では、この理由では描き直さず、false を返す', async () => {
  const on = await change();
  for (const other of ['pipe-in.staleAfterMinutes', 'pipe-in.workDir', 'pipe-in.showOtherWorktrees', 'pipe-in.runMotionX', 'editor.fontSize']) {
    const h = harness([other]);
    assert.equal(on(h.affects, h.rerender), false, other);
    assert.equal(h.calls(), 0, other);
  }
});

test('D0102-AC-03: 変更の知らせに当たるかは、pipe-in.runMotion と pipe-in.runRetry のキーだけで尋ねる', async () => {
  const on = await change();
  const h = harness([]);
  on(h.affects, h.rerender);
  assert.ok(h.asked.length > 0, '尋ねている');
  assert.deepEqual(h.asked.filter((k) => k !== MOTION_KEY && k !== RETRY_KEY), []);
  assert.ok(h.asked.includes(MOTION_KEY) && h.asked.includes(RETRY_KEY), '2 つとも尋ねる');
});
