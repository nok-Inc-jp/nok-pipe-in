// package.json の設定（D0102）：pipe-in.runMotion・pipe-in.runRetry。package.json は読むだけで、書かない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as names from './app/names.ts';

interface Property {
  type?: unknown;
  enum?: unknown;
  default?: unknown;
  enumDescriptions?: unknown;
  description?: unknown;
  scope?: unknown;
}
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  contributes: { configuration: { properties: Record<string, Property> } };
};
const props = manifest.contributes.configuration.properties;
const JAPANESE = /[぀-ヿ一-鿿]/;

const SETTINGS: readonly (readonly [key: string, values: readonly string[], dflt: string, nameConst: string, short: string])[] = [
  ['pipe-in.runMotion', ['train', 'fill', 'none'], 'train', 'SETTING_RUN_MOTION', 'runMotion'],
  ['pipe-in.runRetry', ['arrow', 'heal'], 'arrow', 'SETTING_RUN_RETRY', 'runRetry'],
];

for (const [key, values, dflt, nameConst, short] of SETTINGS) {
  test(`D0102-AC-01: ${key} は文字の設定で、値は ${values.join('・')}、既定は ${dflt}`, () => {
    const p = props[key];
    assert.ok(p !== undefined, `${key} が contributes.configuration にある`);
    assert.equal(p.type, 'string');
    assert.deepEqual(p.enum, values);
    assert.equal(p.default, dflt);
  });

  test(`D0102-AC-01: ${key} の enumDescriptions は値と同じ数で、どれも日本語の説明`, () => {
    const p = props[key];
    assert.ok(p !== undefined, `${key} がある`);
    assert.ok(Array.isArray(p.enumDescriptions), 'enumDescriptions がある');
    assert.equal(p.enumDescriptions.length, values.length);
    for (const d of p.enumDescriptions as unknown[]) {
      assert.equal(typeof d, 'string');
      assert.match(d as string, JAPANESE, `日本語：${String(d)}`);
    }
  });

  test(`D0102-AC-01: ${key} の description は日本語で書かれている`, () => {
    const p = props[key];
    assert.ok(p !== undefined, `${key} がある`);
    assert.equal(typeof p.description, 'string');
    assert.match(p.description as string, JAPANESE);
  });

  test(`D0102-AC-01: ${key} に scope は書かない（既定の window。ユーザーの設定でもワークスペースの設定でも読む）`, () => {
    const p = props[key];
    assert.ok(p !== undefined, `${key} がある`);
    assert.ok(!('scope' in p), `scope: ${String(p.scope)}`);
  });

  test(`D0102-AC-01: ${key} は app/names.ts の ${nameConst}（${short}）と同じ名前（pipe-in. の下の lowerCamelCase）`, () => {
    assert.equal((names as Record<string, unknown>)[nameConst], short);
    assert.equal(key, `${names.SECTION}.${short}`);
    assert.match(short, /^[a-z][A-Za-z0-9]*$/);
  });
}

test('D0102-AC-01: 前の名前の設定は作らない。ほかの設定は消さない（今のまま通る。守る）', () => {
  assert.deepEqual(
    Object.keys(props).filter((k) => !k.startsWith('pipe-in.')),
    [],
  );
  for (const keep of ['pipe-in.workDir', 'pipe-in.pipesDir', 'pipe-in.showOtherWorktrees', 'pipe-in.staleAfterMinutes', 'pipe-in.command', 'pipe-in.notifyWhenWaiting']) {
    assert.ok(keep in props, keep);
  }
});

test('D0102-AC-01: 設定の説明に、点滅は出さないことと OS の「動きを減らす」で動かないことが書かれている（利用者に伝える）', () => {
  const text = `${String(props['pipe-in.runMotion']?.description)} ${JSON.stringify(props['pipe-in.runMotion']?.enumDescriptions)}`;
  assert.match(text, /点滅/);
  assert.match(text, /動きを減らす/);
});
