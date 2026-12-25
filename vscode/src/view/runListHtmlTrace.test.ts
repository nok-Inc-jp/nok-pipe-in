// 実行の一覧の行の足し分（D0102）：失敗の跡（AC-17。D0111 で、別の行から 2 行目の中へ移した）と、読み上げのための印（li の data-done・data-alert。AC-19・AC-21）。
// 跡は retryTraceText(row) が文を返す行だけに足す。不合格の無い行（fails が無い・0）は、今と 1 文字も変えない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RunRow } from '../domain/runList.ts';
import { HOSTILE_NAME } from '../test/displayFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';
import { renderRunList } from './runListHtml.ts';

const withFails = (p: Partial<RunRow>, fails: number): RunRow => ({ ...row(p), fails }) as RunRow;
const html = (r: RunRow): string => renderRunList(listView([r]));
const liOf = (markup: string): string => /<li\b[^>]*>/.exec(markup)?.[0] ?? '';
const subOf = (markup: string): string => /<span class="run-sub">([^<]*)<\/span>/.exec(markup)?.[1] ?? '（2 行目が無い）';

test('D0102-AC-17: fails が 0・無い行は、跡の行が出ず、HTML は fails を持たない今の行と 1 文字も変わらない（今のまま通る。守る）', () => {
  const base = row({ state: 'done', result: '合格' });
  assert.equal(html(withFails({ state: 'done', result: '合格' }, 0)), html(base));
  assert.equal(subOf(html(base)), '合格');
});

test('D0102-AC-17（D0111 で直した）: 失敗の跡は 2 行目に出る。跡が結果まで言うときは結果の言葉を重ねず、言わないときは結果も残す', () => {
  const cases: [Partial<RunRow>, string][] = [
    [{ state: 'done', result: '合格' }, '2 回不合格、直して合格'],
    [{ state: 'done', result: '不合格' }, '検証で不合格'],
    [{ state: 'done', result: '段が失敗' }, '段が失敗・2 回不合格'],
    [{ state: 'done', result: '中止' }, '中止・2 回不合格'],
    [{ state: 'done', result: '実行できず' }, '実行できず・2 回不合格'],
    [{ state: 'running', stage: '実装' }, '実装・2 回不合格'],
    [{ state: 'waiting', stage: '設計', waitingSec: 5 }, '設計・2 回不合格'],
    [{ state: 'idle', stage: '検証' }, '検証・待ち・2 回不合格'],
  ];
  for (const [p, text] of cases) assert.equal(subOf(html(withFails(p, 2))), text, JSON.stringify(p));
});

test('D0102-AC-17: 跡が出ても、行の押せる範囲（button[data-run]）・ほかの中身は変わらない', () => {
  const plain = html(row({ state: 'done', result: '合格' }));
  const traced = html(withFails({ state: 'done', result: '合格' }, 1));
  assert.equal(traced.replace('1 回不合格、直して合格', '合格'), plain, '跡の文のほかは、今の行と同じ');
});

// ---- 読み上げのための印 ----

test('D0102-AC-19: li に、終わった行だけ data-done="1" が付く（動いている・確認待ち・待ちの行には付かない）', () => {
  assert.match(liOf(html(row({ state: 'done', result: '合格' }))), /\sdata-done="1"/);
  assert.match(liOf(html(row({ state: 'done', result: null }))), /\sdata-done="1"/);
  for (const state of ['running', 'waiting', 'idle'] as const) {
    assert.doesNotMatch(liOf(html(row({ state, waitingSec: 3 }))), /data-done/, state);
  }
});

test('D0102-AC-19: li の data-alert は、結果が「不合格」「段が失敗」「実行できず」の行だけにあり、結果の言葉が入る', () => {
  for (const result of ['不合格', '段が失敗', '実行できず']) {
    assert.match(liOf(html(row({ state: 'done', result }))), new RegExp(`\\sdata-alert="${result}"`), result);
  }
  for (const result of ['合格', '中止', null, '知らない結果']) {
    assert.doesNotMatch(liOf(html(row({ state: 'done', result }))), /data-alert/, String(result));
  }
  assert.doesNotMatch(liOf(html(row({ state: 'running' }))), /data-alert/);
});

test('D0102-AC-21: セッション名が <img src=x onerror=alert(1)>" の行でも、一覧の HTML に生の <img と、引用符を抜けた属性が無い（跡の行・data-alert を足しても）', () => {
  const out = html(withFails({ key: 'wt.h|', session: HOSTILE_NAME, state: 'done', result: '不合格' }, 1));
  assert.doesNotMatch(out, /<img\b/);
  assert.doesNotMatch(out, /onerror=alert\(1\)>"/);
  const attrs = liOf(out);
  assert.match(attrs, /data-name="&lt;img src=x onerror=alert\(1\)&gt;&quot;"/);
  assert.match(attrs, /data-alert="不合格"/, 'data-alert（まだ無い）');
  assert.equal(subOf(out), '検証で不合格', '跡の文は決まった言葉だけ');
});
