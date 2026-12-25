// パネルのスクリプト（D0111）：入口と実行の画面の行き来・最初に見せるタブ・くわしい情報・描き直しをまたぐ保持・動きを 1 つにすること。
// 画面の選びはパネルの中だけで持つ。拡張へ送るのは、別の実行を選ぶとき（selectRun）だけで、知らせの種類は増えない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPanelHtml, renderViewBody } from './panelHtml.ts';
import type { StartScreen } from '../domain/entry.ts';
import type { PipelineView } from '../domain/pipelineView.ts';
import type { RunListView } from '../domain/runList.ts';
import { bootPanel } from '../test/fakeDom.ts';
import type { BootOptions, FakeNode, PanelHarness } from '../test/fakeDom.ts';
import { viewOfSnap } from '../test/displayFixtures.ts';
import { snapshot } from '../test/fixtures.ts';
import { finishedView, runningView, waitingView } from '../test/liveFixtures.ts';
import { replyView } from '../test/replyFixtures.ts';
import { SID, listView, sampleRows } from '../test/runListFixtures.ts';

const rows = sampleRows();
const at = (selected: string): RunListView => listView(rows, { selected });
const boot = (start: StartScreen, p: { view?: PipelineView; list?: RunListView; opts?: BootOptions } = {}): PanelHarness =>
  bootPanel(renderPanelHtml(p.view ?? waitingView(40), 'N', p.list ?? at('here|'), null, undefined, start), p.opts);
const render = (h: PanelHarness, p: { view?: PipelineView; list?: RunListView; start?: StartScreen } = {}): void =>
  h.send({ type: 'render', html: renderViewBody(p.view ?? waitingView(40), p.list ?? at('here|'), null, undefined, p.start) });
const one = (h: PanelHarness, selector: string): FakeNode => {
  const el = h.doc.querySelector(selector);
  assert.ok(el, `${selector} がある`);
  return el;
};
const screens = (h: PanelHarness): string[] => h.doc.querySelectorAll('[data-screen]').filter((s) => !s.hidden).map((s) => s.getAttribute('data-screen')!);
const tab = (h: PanelHarness): string[] => h.doc.querySelectorAll('[data-detail-panel]').filter((p) => !p.hidden).map((p) => p.getAttribute('data-detail-panel')!);
const click = (el: FakeNode): void => void el.dispatch('click');
const openRun = (h: PanelHarness, key: string): FakeNode => {
  const el = h.doc.querySelectorAll('button[data-open-run]').find((b) => b.getAttribute('data-open-run') === key);
  assert.ok(el, `入口に ${key} を開くボタンがある`);
  return el;
};
const sentRuns = (h: PanelHarness): unknown[] => h.posted.filter((m) => (m as { type: string }).type !== 'ready');

test('D0111-AC-15: 開いたときの画面は、HTML が決めた始めの画面', () => {
  assert.deepEqual(screens(boot('entry')), ['entry']);
  assert.deepEqual(screens(boot('run')), ['run']);
});

test('D0111-AC-19: 入口で別の実行を押すと、拡張へ選びを送り、その実行の中身が届いてから画面が移る。タブは「いま」', () => {
  const h = boot('entry');
  click(openRun(h, 'here|diagrams'));
  assert.deepEqual(sentRuns(h), [{ type: 'selectRun', id: 'here|diagrams' }]);
  assert.deepEqual(screens(h), ['entry'], '前の実行の中身のまま移らない');
  render(h, { view: runningView(5), list: at('here|diagrams') });
  assert.deepEqual(screens(h), ['run']);
  assert.deepEqual(tab(h), ['now']);
});

test('D0111-AC-19: すでに選んでいる実行なら、すぐ移る。「文書を読む」でも、行のほかの所でも同じ', () => {
  const h = boot('entry');
  click(openRun(h, 'here|'));
  assert.deepEqual(screens(h), ['run']);
  assert.deepEqual(sentRuns(h), []);
  const again = boot('entry');
  click(one(again, '.entry-name'));
  assert.deepEqual(screens(again), ['run']);
});

test('D0111-AC-19: ほかのタブを見ていたあとでも、入口から開くと「いま」が見える', () => {
  const h = boot('run');
  click(one(h, 'button[data-detail-tab="usage"]'));
  click(one(h, 'button[data-open-entry]'));
  assert.deepEqual(screens(h), ['entry']);
  click(openRun(h, 'here|'));
  assert.deepEqual(tab(h), ['now']);
});

test('D0111-AC-19: 「実行の一覧」を押すと入口に戻る。焦点は、移った先の見出しへ移る', () => {
  const h = boot('run');
  click(one(h, 'button[data-open-entry]'));
  assert.deepEqual(screens(h), ['entry']);
  assert.equal(h.doc.activeElement?.getAttribute('data-screen-title'), 'entry');
  click(openRun(h, 'here|'));
  assert.equal(h.doc.activeElement?.getAttribute('data-screen-title'), 'run');
});

test('D0111-AC-20: 描き直しで始めの画面が変わっても、見ている画面は切り替わらない', () => {
  const entry = boot('entry');
  render(entry, { start: 'run' });
  assert.deepEqual(screens(entry), ['entry']);
  const run = boot('run');
  render(run, { start: 'entry' });
  assert.deepEqual(screens(run), ['run']);
});

test('D0111-AC-20: 押した実行が届く前に、ほかの描き直しが来ても移らない。入口に戻ったら、待っていた分は忘れる', () => {
  const h = boot('entry');
  click(openRun(h, 'here|diagrams'));
  render(h);
  assert.deepEqual(screens(h), ['entry']);
  render(h, { list: at('here|diagrams') });
  click(one(h, 'button[data-open-entry]'));
  render(h, { list: at('here|diagrams') });
  assert.deepEqual(screens(h), ['entry']);
});

test('D0111-AC-19: 作業台から流したとき（拡張からの openRun）は、入口を見ていてもその実行の画面に移る', () => {
  const h = boot('entry');
  h.send({ type: 'openRun' });
  assert.deepEqual(screens(h), ['run']);
  assert.deepEqual(tab(h), ['now']);
});

test('D0111-AC-17: 入口のタブで絞り込める。左の一覧の絞り込みの文字は、入口に効かない', () => {
  const h = boot('run');
  h.typeText(one(h, 'input[data-keep="filter"]'), 'あてはまらない文字');
  click(one(h, 'button[data-open-entry]'));
  const shown = (): number => h.doc.querySelectorAll('li[data-entry]').filter((li) => li.closest('[hidden]') === null).length;
  assert.equal(shown(), 8);
  click(one(h, 'button[data-list-tab="waiting"]'));
  assert.equal(shown(), 2);
  render(h);
  assert.equal(shown(), 2, '描き直しても残る');
  assert.equal(one(h, 'button[data-list-tab="waiting"]').getAttribute('aria-selected'), 'true');
});

test('D0111-AC-22: 左の一覧の絞り込みは、名前・セッション ID・ブランチ名で当たる', () => {
  const h = boot('run');
  const hits = (text: string): string[] => {
    h.typeText(one(h, 'input[data-keep="filter"]'), text);
    return h.doc.querySelectorAll('li[data-group]').filter((li) => li.closest('[hidden]') === null).map((li) => li.querySelector('button[data-run]')!.getAttribute('data-run')!);
  };
  assert.deepEqual(hits('CSV'), ['wt.feat-x|']);
  assert.deepEqual(hits(SID.diagrams.slice(0, 8)), ['here|diagrams']);
  assert.deepEqual(hits('fix/login'), ['wt.fix-login|']);
});

test('D0111-AC-23: 「くわしい情報」を押すと、セッション ID と最後に動いた時刻が出る。描き直しても開いたまま', () => {
  const h = boot('run');
  const body = (): FakeNode => one(h, '[data-more-body]');
  assert.equal(body().hidden, true);
  click(one(h, 'button[data-more]'));
  assert.equal(body().hidden, false);
  assert.match(h.text(body()), new RegExp(`セッション ID ${SID.here}.*最後に動いた 10/17 10:05`));
  render(h);
  assert.equal(body().hidden, false);
  assert.equal(one(h, 'button[data-more]').getAttribute('aria-expanded'), 'true');
  click(one(h, 'button[data-more]'));
  assert.equal(body().hidden, true);
});

test('D0111-AC-21: 最初は「いま」。今のタブは「いま」の右に並び、押すと切り替わって描き直しでも残る', () => {
  const h = boot('run');
  assert.deepEqual(h.doc.querySelectorAll('button[data-detail-tab]').map((b) => h.text(b)), ['いま', '図と出力', '成果物', 'エージェント・スキル', '使用量']);
  assert.deepEqual(tab(h), ['now']);
  for (const name of ['diagram', 'artifacts', 'tools', 'usage']) {
    click(one(h, `button[data-detail-tab="${name}"]`));
    render(h);
    assert.deepEqual(tab(h), [name]);
  }
});

test('D0111-AC-24: 道のりを作れない記録では「図と出力」が最初に出る。作れる記録に替わると「いま」になる', () => {
  const none = viewOfSnap(snapshot({ stateJson: null, artifacts: {} }));
  const h = boot('run', { view: none, list: listView([]) });
  assert.deepEqual(tab(h), ['diagram']);
  render(h, { view: runningView(5) });
  assert.deepEqual(tab(h), ['now']);
});

test('D0111-AC-26: 文書を途中まで送っているあいだに描き直しても、位置が変わらない。文書が替わったら先頭から', () => {
  const withDoc = (text: string): PipelineView => {
    const view = waitingView(40);
    Object.assign(view.artifacts.find((a) => a.name === '01_requirements.md')!, { ready: true, text });
    return view;
  };
  const h = boot('run', { view: withDoc('# a') });
  one(h, '[data-scroll="now"]').scrollTop = 240;
  render(h, { view: withDoc('# a') });
  assert.equal(one(h, '[data-scroll="now"]').scrollTop, 240);
  render(h, { view: finishedView() });
  assert.notEqual(h.doc.querySelector('[data-scroll="now"]')?.scrollTop, 240);
});

test('D0111-AC-19: 別の実行へ移ったら、「いま」は先頭から見せる', () => {
  const h = boot('run', { view: runningView(5) });
  one(h, '[data-scroll="now"]').scrollTop = 120;
  render(h, { view: runningView(5), list: at('here|diagrams') });
  assert.equal(one(h, '[data-scroll="now"]').scrollTop, 0);
});

const waitingReply = (): PipelineView => {
  const view = waitingView(40);
  view.reply = { stage: 'requirements', label: '要件定義', id: 'id-1', doc: '01_requirements.md', waitingSec: 40, sent: false, stalled: false };
  return view;
};

test('D0111-AC-28: 「いま」のボタンの返事は、今までと同じ知らせ（reply）で送る。場所・段・識別子は送らない', () => {
  const h = boot('run', { view: waitingReply() });
  click(one(h, 'button[data-reply="approve"]'));
  assert.deepEqual(sentRuns(h), [{ type: 'reply', action: 'approve' }]);
  click(one(h, 'button[data-reply="approve"]'));
  assert.equal(sentRuns(h).length, 1, '送ったあとは 2 度送らない');
});

test('D0111-AC-26: 直してほしい点を書いている間に描き直しても、字と枠が残る', () => {
  const h = boot('run', { view: waitingReply() });
  click(one(h, 'button[data-reply="revise-open"]'));
  h.typeText(one(h, 'textarea[data-keep="reply-feedback"]'), '列を足して');
  render(h, { view: waitingReply() });
  assert.equal(one(h, 'textarea[data-keep="reply-feedback"]').value, '列を足して');
  assert.equal(one(h, '[data-reply-pane="revise"]').hidden, false);
});

test('D0111-AC-07: 「動きを止める」は道のりの玉も止める。描き直しても止まったまま', () => {
  const h = boot('run', { view: runningView(5) });
  const still = (): boolean[] => ['.track', 'svg.flow'].map((s) => one(h, s).classList.contains('is-still'));
  assert.deepEqual(still(), [false, false]);
  click(one(h, 'button[data-keep="motion-stop"]'));
  assert.deepEqual(still(), [true, true]);
  render(h, { view: runningView(6) });
  assert.deepEqual(still(), [true, true]);
});

test('D0111-AC-07: 「図と出力」を見ているあいだは、道のりの玉を隠す（続けて動くものは 1 つ）', () => {
  const h = boot('run', { view: runningView(5) });
  const quiet = (): boolean => one(h, '.track').classList.contains('is-quiet');
  assert.equal(quiet(), false);
  click(one(h, 'button[data-detail-tab="diagram"]'));
  assert.equal(quiet(), true);
  render(h, { view: runningView(6) });
  assert.equal(quiet(), true);
  click(one(h, 'button[data-detail-tab="now"]'));
  assert.equal(quiet(), false);
});

// 隠れている間は、ブラウザは高さを 0 と答え、位置も失う。開いたときに末尾へ寄せる
test('D0111-AC-21: 「図と出力」を初めて開いたとき、出力は末尾が見える。末尾を見ていてほかのタブへ移ったあとも、戻ると新しい末尾が見える', () => {
  const layout: BootOptions['layout'] = (n) => (n.getAttribute('data-scroll') === 'output' ? { scrollHeight: 600, clientHeight: 100 } : null);
  const h = boot('run', { view: finishedView(), opts: { layout } });
  const output = (): FakeNode => one(h, '[data-scroll="output"]');
  const tabTo = (name: string): void => click(one(h, `button[data-detail-tab="${name}"]`));
  tabTo('diagram');
  assert.equal(output().scrollTop, 500);
  tabTo('now');
  render(h, { view: finishedView() });
  output().scrollTop = 0;
  tabTo('diagram');
  assert.equal(output().scrollTop, 500);
  output().scrollTop = 120;
  tabTo('now');
  output().scrollTop = 0;
  tabTo('diagram');
  assert.equal(output().scrollTop, 120, '途中を読んでいたら、その位置に戻る');
});

// ---- 隠して、また見せたとき（文書をエディタで開くと、同じ場所のパネルは隠れ、戻ると作り直される） ----

test('D0111-AC-20: 文書をエディタで開いて戻っても、見ていた画面とタブのまま（作り直したページは、始めの画面に戻さない）', () => {
  const state = { value: undefined as unknown };
  const first = boot('entry', { opts: { state } });
  assert.deepEqual(screens(first), ['entry'], '残した値が無ければ、始めの画面');
  click(openRun(first, 'here|'));
  const again = boot('entry', { opts: { state } });
  assert.deepEqual(screens(again), ['run']);
  assert.deepEqual(tab(again), ['now']);
  click(again.doc.querySelectorAll('button[data-detail-tab]').find((b) => b.getAttribute('data-detail-tab') === 'diagram')!);
  assert.deepEqual(tab(boot('entry', { opts: { state } })), ['diagram']);
  click(one(boot('entry', { opts: { state } }), 'button[data-open-entry]'));
  assert.deepEqual(screens(boot('run', { opts: { state } })), ['entry'], '入口に戻ったことも残る');
});

test('D0111-AC-20: 拡張へ選びを送って移ったときと、作業台から流して移ったときも、戻ると実行の画面のまま', () => {
  const state = { value: undefined as unknown };
  const h = boot('entry', { opts: { state } });
  click(openRun(h, 'here|diagrams'));
  assert.deepEqual(screens(boot('entry', { opts: { state } })), ['entry'], 'まだ移っていないうちは入口');
  render(h, { view: runningView(5), list: at('here|diagrams') });
  assert.deepEqual(screens(boot('entry', { opts: { state } })), ['run']);
  const flowed = { value: undefined as unknown };
  boot('entry', { opts: { state: flowed } }).send({ type: 'openRun' });
  assert.deepEqual(screens(boot('entry', { opts: { state: flowed } })), ['run']);
});

test('D0111-AC-20: 残した値がおかしいときと、値を残せない環境では、始めの画面から出す', () => {
  for (const value of [null, 7, 'run', { screen: 'x', tab: 3, list: {}, filter: 1, more: 'y', draft: 5 }]) {
    const h = boot('entry', { opts: { state: { value } } });
    assert.deepEqual(screens(h), ['entry'], JSON.stringify(value));
    assert.deepEqual(tab(h), ['now']);
  }
  assert.deepEqual(screens(boot('entry')), ['entry']);
});

test('D0111-AC-20: 書きかけの「直してほしい点」は、戻っても同じ確認なら残る。違う確認には入れず、送ったあとは残さない', () => {
  const state = { value: undefined as unknown };
  const reply = (id?: string): PipelineView => {
    const v = replyView();
    return id === undefined ? v : { ...v, reply: { ...v.reply!, id } };
  };
  const area = (h: PanelHarness): FakeNode => one(h, 'textarea[data-keep="reply-feedback"]');
  const pane = (h: PanelHarness): string[] => h.doc.querySelectorAll('[data-reply-pane]').filter((p) => !p.hidden).map((p) => p.getAttribute('data-reply-pane')!);
  const press = (h: PanelHarness, kind: string): void => click(h.doc.querySelectorAll('button[data-reply]').find((b) => b.getAttribute('data-reply') === kind)!);
  const h = boot('run', { view: reply(), opts: { state } });
  press(h, 'revise-open');
  area(h).value = 'AC-02 を 2 つに分けて';
  area(h).dispatch('input');
  const again = boot('run', { view: reply(), opts: { state } });
  assert.deepEqual(pane(again), ['revise']);
  assert.equal(area(again).value, 'AC-02 を 2 つに分けて');
  // 作り直したページの始めの中身は、開いたときの古いもの。届いた今の中身が同じ確認なら、そこで戻す
  const late = boot('run', { view: waitingView(40), opts: { state } });
  render(late, { view: reply() });
  assert.equal(area(late).value, 'AC-02 を 2 つに分けて');
  const other = boot('run', { view: reply('0123456789abcdef0123456789abcdef'), opts: { state } });
  assert.deepEqual(pane(other), ['choose']);
  assert.equal(area(other).value, '');
  press(again, 'revise-send');
  assert.deepEqual(pane(boot('run', { view: reply(), opts: { state } })), ['choose']);
});
