// パネルから来る「表示の設定を開く」知らせ（D0102-AC-23）：{ type: 'openDisplaySettings' }。値は持たず、余分な鍵は読まない・返す物に入れない。
// 開く先（pipe-in.run で絞った設定画面）は拡張が決める。ここは知らせの形の検めだけ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWebviewMessage } from './messages.ts';

test('D0102-AC-23: { type: "openDisplaySettings" } を受け付け、type だけの知らせにして返す', () => {
  assert.deepEqual(parseWebviewMessage({ type: 'openDisplaySettings' }), { type: 'openDisplaySettings' });
});

const EXTRAS: readonly (readonly [string, Record<string, unknown>])[] = [
  ['query（絞り込みの文字）', { query: '@id:pipe-in.runMotion' }],
  ['command（コマンド名）', { command: 'workbench.action.openSettings' }],
  ['name・id・path・section', { name: 'x', id: 'here|', path: '/etc/passwd', section: 'editor' }],
  ['value（設定の値）', { value: 'fill', key: 'pipe-in.runMotion' }],
  ['action・feedback（返事の鍵）', { action: 'approve', feedback: '直して' }],
  ['入れ子のオブジェクト', { args: { a: 1 }, nested: { type: 'ready' } }],
];
for (const [what, extra] of EXTRAS) {
  test(`D0102-AC-23: 余分な鍵（${what}）が付いていても、受けた値は使わず、返す物に入れない`, () => {
    const got = parseWebviewMessage({ type: 'openDisplaySettings', ...extra });
    assert.deepEqual(got, { type: 'openDisplaySettings' });
    assert.deepEqual(Object.keys(got as object), ['type']);
  });
}

test('D0102-AC-23: type が違う・無い・文字でない値は受け付けない（null）。大文字の違いも受け付けない', () => {
  for (const bad of [{ type: 'OpenDisplaySettings' }, { type: 'openDisplaySetting' }, { type: 'openSettings' }, { type: 3 }, { type: null }, {}, null, 'openDisplaySettings', 7, []]) {
    assert.equal(parseWebviewMessage(bad), null, JSON.stringify(bad));
  }
});

test('D0102-AC-23: これまでの 4 種類の知らせ（ready・openArtifact・selectRun・reply）は、今までどおり読める（今のまま通る。守る）', () => {
  assert.deepEqual(parseWebviewMessage({ type: 'ready' }), { type: 'ready' });
  assert.deepEqual(parseWebviewMessage({ type: 'openArtifact', name: '01_requirements.md' }), { type: 'openArtifact', name: '01_requirements.md' });
  assert.deepEqual(parseWebviewMessage({ type: 'selectRun', id: 'here|' }), { type: 'selectRun', id: 'here|' });
  assert.deepEqual(parseWebviewMessage({ type: 'reply', action: 'approve' }), { type: 'reply', action: 'approve' });
  assert.equal(parseWebviewMessage({ type: 'selectRun', id: 3 }), null);
});
