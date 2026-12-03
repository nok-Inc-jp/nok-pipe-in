// 読み上げの知らせ（D0102）：不合格の知らせ（role="alert"。AC-19）と、新しい実行の履歴（role="log"。AC-20）、悪い名前の扱い（AC-21）。
// 実行の一覧の行（data-done・data-alert・data-name）をスクリプトが描き直しごとに見比べ、見えない欄へ textContent で文を入れる。
// 最初の描き直し（パネルを開いた直後）は、覚えるだけで何も出さない。偽の DOM（test/fakeDom.ts）と偽の時計の上で動かす。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootPanel } from '../test/fakeDom.ts';
import type { FakeNode, PanelHarness } from '../test/fakeDom.ts';
import { HOSTILE_NAME, bodyWith, panelWith } from '../test/displayFixtures.ts';
import { finishedView } from '../test/liveFixtures.ts';
import { listView, row } from '../test/runListFixtures.ts';
import type { RunRow } from '../domain/runList.ts';

const NONCE = 'TESTNONCE';
const D = { motion: 'train', retry: 'arrow' } as const;
const view = finishedView();

type Spec = { key: string; name: string; state: RunRow['state']; result?: string | null; previous?: boolean };
const rowOf = (s: Spec): RunRow => row({ key: s.key, session: s.name, state: s.state, result: s.result ?? null, previous: s.previous ?? false });
const listOf = (specs: Spec[]) => listView(specs.map(rowOf), { selected: specs[0]?.key ?? 'here|' });
const boot = (specs: Spec[]): PanelHarness => bootPanel(panelWith(view, NONCE, listOf(specs), null, D));
const send = (h: PanelHarness, specs: Spec[]): void => h.send({ type: 'render', html: bodyWith(view, listOf(specs), null, D) });

const region = (h: PanelHarness, kind: 'alert' | 'log'): FakeNode => {
  const el = h.doc.querySelector(`[data-live="${kind}"]`);
  assert.ok(el !== null, `${kind} の見えない欄（[data-live="${kind}"]）がある（まだ無い）`);
  return el;
};
const alertText = (h: PanelHarness): string => region(h, 'alert').textContent;
const logLines = (h: PanelHarness): string[] => region(h, 'log').querySelectorAll('p').map((p) => p.textContent);

const run = (name: string, state: RunRow['state'] = 'running', result: string | null = null, key = `wt.${name}|`): Spec => ({ key, name, state, result });
const failed = (name: string, result = '不合格', key = `wt.${name}|`): Spec => run(name, 'done', result, key);

// ---- AC-19：不合格の知らせ ----

test('D0102-AC-19: 一覧の実行が「動いている」から「不合格」に変わる描き直しを 2 回続けて送ると、alert の欄に「<セッション名>：不合格」が 1 回だけ入る', () => {
  const h = boot([run('夜の作業')]);
  assert.equal(alertText(h), '', '最初は空');
  send(h, [failed('夜の作業')]);
  assert.equal(alertText(h), '夜の作業：不合格');
  region(h, 'alert').textContent = '';
  send(h, [failed('夜の作業')]);
  assert.equal(alertText(h), '', '同じ描き直しをもう一度送っても、もう入れない');
});

test('D0102-AC-19: パネルを開いた最初の描き直しで、すでに不合格の実行があっても、alert の欄には入らない', () => {
  const h = boot([failed('前からの失敗')]);
  assert.equal(alertText(h), '');
  send(h, [failed('前からの失敗')]);
  assert.equal(alertText(h), '', '続く描き直しでも入らない');
});

test('D0102-AC-19: 「段が失敗」「実行できず」で終わったときも知らせる。「合格」「中止」では知らせない', () => {
  for (const [result, expected] of [['段が失敗', 'a：段が失敗'], ['実行できず', 'a：実行できず'], ['合格', ''], ['中止', '']] as const) {
    const h = boot([run('a')]);
    send(h, [failed('a', result)]);
    assert.equal(alertText(h), expected, result);
  }
});

test('D0102-AC-19: 同じ描き直しで 2 つ以上が失敗で終わると、「、」でつなぐ', () => {
  const h = boot([run('一つ目'), run('二つ目'), run('三つ目')]);
  send(h, [failed('一つ目'), failed('二つ目', '段が失敗'), run('三つ目', 'done', '合格')]);
  assert.equal(alertText(h), '一つ目：不合格、二つ目：段が失敗');
});

test('D0102-AC-19: 見えたときにはもう終わっていた実行（新しく現れた失敗の行）は知らせない', () => {
  const h = boot([run('a')]);
  send(h, [run('a'), failed('b')]);
  assert.equal(alertText(h), '');
});

test('D0102-AC-19: 終わった行が --review で続けられ（動いている）、また失敗で終わったら、もう一度知らせる。続けられるまでは 1 回だけ', () => {
  const h = boot([failed('a')]);
  send(h, [run('a')]);
  assert.equal(alertText(h), '');
  send(h, [failed('a')]);
  assert.equal(alertText(h), 'a：不合格');
});

test('D0102-AC-19: 一覧から行が消えたあと、また現れたときは未見として扱い、失敗で現れても知らせない', () => {
  const h = boot([run('a'), run('b')]);
  send(h, [run('b')]);
  send(h, [failed('a'), run('b')]);
  assert.equal(alertText(h), '');
});

// ---- AC-20：新しい実行の履歴 ----

test('D0102-AC-20: 一覧に新しい実行が 1 つ増える描き直しを送ると、log の欄に「新しい実行：<セッション名>」が 1 行足される。最初の描き直しでは足されない', () => {
  const h = boot([run('最初の実行')]);
  assert.deepEqual(logLines(h), []);
  send(h, [run('最初の実行'), run('二つ目')]);
  assert.deepEqual(logLines(h), ['新しい実行：二つ目']);
  send(h, [run('最初の実行'), run('二つ目')]);
  assert.deepEqual(logLines(h), ['新しい実行：二つ目'], '同じ行は 2 回足さない');
});

test('D0102-AC-20: 履歴は欄の末尾へ足す（古いものが先、新しいものが後）', () => {
  const h = boot([run('a')]);
  send(h, [run('a'), run('b')]);
  send(h, [run('a'), run('b'), run('c')]);
  assert.deepEqual(logLines(h), ['新しい実行：b', '新しい実行：c']);
});

test('D0102-AC-20: 終わった行・前の実行（archive）の行は、現れても足さない', () => {
  const h = boot([run('a')]);
  send(h, [run('a'), failed('終わっていた'), { key: 'here|archive/old', name: '前の実行', state: 'done', result: '合格', previous: true }]);
  assert.deepEqual(logLines(h), []);
});

test('D0102-AC-20: 見た行が消えて、また現れても足さない（見たことは覚えたまま）', () => {
  const h = boot([run('a')]);
  send(h, [run('a'), run('b')]);
  send(h, [run('a')]);
  send(h, [run('a'), run('b')]);
  assert.deepEqual(logLines(h), ['新しい実行：b']);
});

test('D0102-AC-20: 25 回足すと、残るのは新しい方の 20 行（古い方から消える）', () => {
  const specs: Spec[] = [run('first')];
  const h = boot(specs);
  for (let i = 1; i <= 25; i++) {
    specs.push(run(`r${i}`));
    send(h, [...specs]);
  }
  const lines = logLines(h);
  assert.equal(lines.length, 20);
  assert.equal(lines[0], '新しい実行：r6');
  assert.equal(lines[19], '新しい実行：r25');
});

test('D0102-AC-20: alert の欄には履歴を足さず、log の欄には不合格の知らせを足さない（別々の欄）', () => {
  const h = boot([run('a')]);
  send(h, [failed('a'), run('b')]);
  assert.equal(alertText(h), 'a：不合格');
  assert.deepEqual(logLines(h), ['新しい実行：b']);
});

// ---- AC-21：悪い名前 ----

test('D0102-AC-21: セッション名が <img src=x onerror=alert(1)>" の実行でも、知らせと履歴は文字のまま入り、img の要素は作られない', () => {
  const h = boot([run(HOSTILE_NAME, 'running', null, 'wt.h|')]);
  send(h, [failed(HOSTILE_NAME, '不合格', 'wt.h|'), run('新しい', 'running', null, 'wt.n|')]);
  assert.equal(alertText(h), `${HOSTILE_NAME}：不合格`);
  send(h, [failed(HOSTILE_NAME, '不合格', 'wt.h|'), run('新しい', 'running', null, 'wt.n|'), run(HOSTILE_NAME, 'running', null, 'wt.h2|')]);
  assert.ok(logLines(h).includes(`新しい実行：${HOSTILE_NAME}`), `履歴に文字のまま入る：${JSON.stringify(logLines(h))}`);
  assert.equal(h.doc.querySelectorAll('img').length, 0, 'img の要素が無い');
  assert.equal(region(h, 'alert').querySelectorAll('img').length, 0, 'alert の欄に img が無い');
});

test('D0102-AC-21: 悪い名前の行の HTML（data-name・data-alert）は、引用符を抜けず、生の <img を持たない', () => {
  const html = bodyWith(view, listOf([failed(HOSTILE_NAME, '不合格', 'wt.h|')]), null, D);
  assert.doesNotMatch(html, /<img\b/);
  assert.match(html, /data-name="&lt;img src=x onerror=alert\(1\)&gt;&quot;"/);
  assert.match(html, /<li [^>]*data-done="1"[^>]*>/, '終わった行に data-done（まだ無い）');
  assert.match(html, /data-alert="不合格"/, '失敗の行に data-alert（まだ無い）');
});
