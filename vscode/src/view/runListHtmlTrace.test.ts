// 実行の一覧の行の足し分（D0102）：失敗の跡の行（span.run-trace。AC-17）と、読み上げのための印（li の data-done・data-alert。AC-19・AC-21）。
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
const TRACE = /<span class="run-trace (is-healed|is-failed)">([^<]*)<\/span>/;

test('D0102-AC-17: fails が 0・無い行は、跡の行が出ず、HTML は fails を持たない今の行と 1 文字も変わらない（今のまま通る。守る）', () => {
  const base = row({ state: 'done', result: '合格' });
  assert.equal(html(withFails({ state: 'done', result: '合格' }, 0)), html(base));
  assert.doesNotMatch(html(base), /run-trace/);
});

test('D0102-AC-17: 終わった行で結果が「合格」、不合格が 1 回以上なら、2 行目の下に is-healed の跡「N回失敗 → やり直しで合格」が出る', () => {
  const out = html(withFails({ state: 'done', result: '合格' }, 2));
  const m = TRACE.exec(out);
  assert.ok(m !== null, '跡の行がある（まだ無い）');
  assert.equal(m[1], 'is-healed');
  assert.equal(m[2], '2回失敗 → やり直しで合格');
  assert.ok(out.indexOf('class="run-sub"') < out.indexOf('class="run-trace'), '2 行目の後ろ');
  assert.ok(out.indexOf('class="run-trace') < out.indexOf('class="run-id"'), '3 行目（ID）の前');
  // D0102 で直した：一覧の上のタブのボタンの </button> に当たらないよう、行のボタン（run-row）の始まりから数えた最初の </button> と比べる
  const rowStart = out.search(/<button\b[^>]*class="[^"]*\brun-row\b/);
  assert.ok(rowStart >= 0, '行のボタン（run-row）がある');
  const rowEnd = out.indexOf('</button>', rowStart);
  assert.ok(rowEnd > rowStart, '行のボタンの閉じがある');
  const traceAt = out.indexOf('class="run-trace');
  assert.ok(rowStart < traceAt && traceAt < rowEnd, '行のボタンの中');
});

test('D0102-AC-17: 結果が「不合格」（TEST_FAILED）の行は is-failed の「検証で不合格」', () => {
  const m = TRACE.exec(html(withFails({ state: 'done', result: '不合格' }, 1)));
  assert.ok(m !== null, '跡の行がある（まだ無い）');
  assert.equal(m[1], 'is-failed');
  assert.equal(m[2], '検証で不合格');
});

test('D0102-AC-17: 「段が失敗」「中止」「実行できず」で終わった行と、動いている・確認待ちの行は is-failed の「N回失敗」', () => {
  const cases: [Partial<RunRow>, string][] = [
    [{ state: 'done', result: '段が失敗' }, '2回失敗'],
    [{ state: 'done', result: '中止' }, '2回失敗'],
    [{ state: 'done', result: '実行できず' }, '2回失敗'],
    [{ state: 'running' }, '2回失敗'],
    [{ state: 'waiting', waitingSec: 5 }, '2回失敗'],
  ];
  for (const [p, text] of cases) {
    const m = TRACE.exec(html(withFails(p, 2)));
    assert.ok(m !== null, `${JSON.stringify(p)} に跡の行がある（まだ無い）`);
    assert.deepEqual([m[1], m[2]], ['is-failed', text], JSON.stringify(p));
  }
});

test('D0102-AC-17: 跡の行が出ても、行の押せる範囲（button[data-run]）・ほかの行の中身は変わらない（行の数・data-run は同じ）', () => {
  const plain = html(row({ state: 'done', result: '合格' }));
  const traced = html(withFails({ state: 'done', result: '合格' }, 1));
  assert.equal((traced.match(/data-run=/g) ?? []).length, (plain.match(/data-run=/g) ?? []).length);
  assert.equal(traced.replace(TRACE, ''), plain, '跡の行を除くと、今の行と同じ');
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
  assert.match(out, /run-trace/, '跡の行は出る（まだ無い）');
  const attrs = liOf(out);
  assert.match(attrs, /data-name="&lt;img src=x onerror=alert\(1\)&gt;&quot;"/);
  assert.match(attrs, /data-alert="不合格"/, 'data-alert（まだ無い）');
  assert.match(out, /<span class="run-trace is-failed">検証で不合格<\/span>/, '跡の文は決まった言葉だけ');
});
