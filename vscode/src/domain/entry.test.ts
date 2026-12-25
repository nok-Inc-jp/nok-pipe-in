// 入口（D0111・純粋）：始めに出す画面・見出し・行のことば・段の数だけ区切った棒の元。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needFunction, needModule } from '../test/needModule.ts';
import { devSnapshot, rowOfSnap } from '../test/displayFixtures.ts';
import { row, sampleRows } from '../test/runListFixtures.ts';
import { loopSnapshot, runningSnapshot, waitingSnapshot } from '../test/liveFixtures.ts';
import { snapshot } from '../test/fixtures.ts';
import type { RunRow } from './runList.ts';

const MOD = 'domain/entry.ts';
const load = (): Promise<unknown> => needModule(import.meta.url, './entry.ts');
const startScreen = async (rows: RunRow[]): Promise<string> => needFunction<(r: RunRow[]) => string>(await load(), 'startScreen', MOD)(rows);
const title = async (rows: RunRow[]): Promise<string> => needFunction<(r: RunRow[]) => string>(await load(), 'entryTitle', MOD)(rows);
const line = async (r: RunRow): Promise<string> => needFunction<(r: RunRow) => string>(await load(), 'entryLine', MOD)(r);

test('D0111-AC-15: 確認待ちと動いている実行が合わせて 2 つ以上なら入口、1 つ以下なら実行の画面', async () => {
  const w = row({ key: 'a', state: 'waiting' });
  const r = row({ key: 'b', state: 'running' });
  const done = row({ key: 'c', state: 'done' });
  assert.equal(await startScreen([w, r]), 'entry');
  assert.equal(await startScreen([w, w]), 'entry');
  assert.equal(await startScreen([r, r, done]), 'entry');
  assert.equal(await startScreen([w, done, done]), 'run');
  assert.equal(await startScreen([done, done]), 'run');
  assert.equal(await startScreen([]), 'run');
});

test('D0111-AC-15: 段の合間（待ち）の実行は、動いている実行に数えない', async () => {
  assert.equal(await startScreen([row({ key: 'a', state: 'waiting' }), row({ key: 'b', state: 'idle' }), row({ key: 'c', state: 'idle' })]), 'run');
});

test('D0111-AC-16: 見出しは、確認待ち → 動いている → どちらも無い、の順に決まる', async () => {
  assert.equal(await title(sampleRows()), '2 件があなたの確認を待っています');
  assert.equal(await title([row({ state: 'running' }), row({ key: 'b', state: 'done' })]), '1 件が動いています');
  assert.equal(await title([row({ state: 'done' }), row({ key: 'b', state: 'idle' })]), '動いている実行はありません');
  assert.equal(await title([]), '動いている実行はありません');
});

test('D0111-AC-17: 行のことばは、段の名前と状態。終わった行は結果と日付', async () => {
  assert.equal(await line(row({ state: 'waiting', stage: '要件定義' })), '要件定義の確認待ち');
  assert.equal(await line(row({ state: 'running', stage: '実装（2 回目）' })), '実装の 2 回目が動いている');
  assert.equal(await line(row({ state: 'running', stage: '設計' })), '設計が動いている');
  assert.equal(await line(row({ state: 'idle', stage: '設計' })), '設計のあと、次を待っている');
  assert.equal(await line(row({ state: 'idle', stage: '—' })), '次を待っている');
  assert.equal(await line(row({ state: 'done', result: '合格', updatedDate: '10/17' })), '合格・10/17');
  assert.equal(await line(row({ state: 'done', result: null, updatedDate: '—' })), '終わった');
});

test('D0111-AC-17: 行は、段の数だけ状態の並びを持つ（道のりの駅と同じ状態）', () => {
  assert.deepEqual(rowOfSnap(waitingSnapshot()).steps, ['waiting', 'pending', 'pending', 'pending', 'pending']);
  assert.deepEqual(rowOfSnap(runningSnapshot()).steps?.slice(0, 3), ['done', 'running', 'pending']);
  assert.deepEqual(rowOfSnap(devSnapshot({ fails: 0, final: 'PASSED' })).steps, ['done', 'skipped', 'skipped', 'done', 'done']);
  assert.equal(rowOfSnap(loopSnapshot({ sendBack: 1, running: true })).steps?.length, 5);
});

test('D0111-AC-24: 段が分からない記録の行は、並びを持たない（棒を出さない）', () => {
  assert.deepEqual(rowOfSnap(snapshot({ stateJson: null, artifacts: {} })).steps, []);
});
