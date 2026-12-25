// パネルの中で動く小さなスクリプト（文字列）。panelHtml.ts が <script nonce> に入れる。外部の読み込みはしない。
// render を受けたら本体を差し替え、ボタンで openArtifact・selectRun、読み込み後に ready を送る。確認待ちの帯のボタンでは reply（D0079）を、「表示の設定」のボタンでは openDisplaySettings（D0102）を送る。拡張へ送るメッセージはこの 5 種類だけ。
// D0079：確認待ちの帯の返事（承認・修正を依頼・中止）。状態（choose・revise・confirm・sent）と入力中の文字は変数だけで持ち、識別子（data-reply-id）が同じ描き直しなら保つ。
// 日本語入力の変換中の描き直しは、返事の入力欄（data-keep="reply-feedback"）でも取っておき、終わったあとに 1 回だけ適用する。拡張が書けなかったとき（replyRefused）は押す前の状態に戻す。
// 理由を持つ節（data-reasons）を押す・Enter・Space で、その節の理由の欄を開け閉めする。選びはこの中だけで持ち、拡張へは送らない。
// 枠の中の段の節（data-logpick。D0063）を押す・Enter・Space で、右の出力の欄をその段のログ（data-log-for）に替える。もう一度押す・ほかの節を押すと既定の欄に戻る。
// 理由の選び（picked）とログの選び（pickedLog）は排他。選びはこの変数だけで持ち、拡張へは送らず、保存もしない。
// 時間の数え上げ（D0017）：[data-elapsed] は「基準の秒」。基準を受けた時刻（このパネルの時計）からの差だけを足し、記録の時刻は読まない。
// タイマーは1つだけ。見えていない間と、数える要素が無いときは回さない。
// 止まっているかも（D0021）：[data-quiet] は「最後の更新からの秒（基準）」、data-stale-after は「目安の秒」。同じ数え上げの中で、
// 基準＋差 が目安に届いた要素に is-stale を付ける。付けるだけで、外すのは描き直し（DOM ごとの入れ替え）だけ。数字だけの整数の文字でない値は読み取らない。
// 数える要素は [data-elapsed] と [data-quiet] の両方（どちらか 1 つでもあればタイマーを回す）。
// 戻る矢印の光り：data-count が前の描き直しより増えたときだけ is-new を付け（動きを減らす設定では付けない）、
// 光り始めから FLASH_MS のあいだは描き直しをまたいで付け直す。
// D0019 で足したもの（どれもパネルの中だけで決め、拡張へ送らず、保存もしない）：
// - 絞り込みの入力（data-keep="filter"。左の一覧だけに効く）・状態のタブ（data-list-tab。入口だけに効く）・詳細のタブ（data-detail-tab）。
// - 描き直しをまたぐ保持：入力の文字・タブの選び・各枠（data-scroll）のスクロール位置・焦点（data-keep・data-run・data-reasons を持つ要素）と入力の選択範囲。
//   選んだ run が変わったときは、図の枠・出力・時系列・ページの位置を先頭に戻す（一覧の位置・絞り込み・タブの選びは残す）。
// - 図の拡大縮小（AC-79）：Ctrl（⌘）＋ホイールと図の枠のボタンで 50%〜200%（10% 刻み）。倍率は svg の width 属性で効かせ、描き直しのあとも付け直す。
// - 日本語入力の変換中（compositionstart から compositionend まで）に来た描き直しは取っておき、終わったあとに最後の 1 回だけ適用する。
// D0025 で足したもの（「成果物」のタブ。どれもパネルの変数だけで持ち、拡張へは送らず、保存もしない）：
// - 成果物の選び：一覧の行（data-art-pick）を押すと、その成果物を選ぶ（artPicked）。押していないあいだは、HTML が決めた既定（data-art-default）を見せる。
//   選んだ成果物が「まだない」になる・一覧から消えたら、選びを捨てて既定に戻す。見える成果物が替わったら、記憶したスクロールを捨てて先頭から見せる。
// - スクロールの記憶は、枠が data-scroll-name を持つときは名前つき（名前が合うときだけ戻す）。外側の枠（detail・panel-artifacts）も覚える。
// - 選んだ行へ寄せる（revealArtRow）：選びが替わったときだけ、一覧の枠の中に見える位置まで動かす。枠が見えていないあいだは持ち越し、見えたときに寄せる。
// - 焦点：戻す先が隠れたプレビュー・押せない行のときは、見えているプレビューの枠へ移す。
// - 見る実行が替わったときは、選びを既定に戻し、成果物まわりのスクロールを先頭に戻す。
// D0050 で足したもの（「エージェント・スキル」のタブ。新しい仕組みは足さず、既存の仕組みがそのまま働く）：
// - タブの切り替え（data-detail-tab="tools"）・縦の位置（パネル data-scroll="panel-tools"）・横の位置（表の枠 data-scroll="tools-table"）・焦点（枠の data-keep="tools-table"）は、
//   これまでの data-detail-tab・data-scroll・data-keep の仕組みで描き直しをまたいで残る。送るメッセージは増えない。
// - 見る実行が替わったときだけ、panel-tools と tools-table の位置を先頭に戻す（消す一覧に足しただけ）。
// - 別のタブを見ていて表の枠が隠れているあいだは、枠そのものは焦点を持てない。そのとき焦点があった要素（別のタブのボタンなど）が、描き直しのあとも同じ要素に戻る。
//   タブに戻ったときに枠へ焦点を移す動きは足さない（押したタブのボタンの焦点を横取りしないため）。
import { FILL_MAX, FILL_MIN, FILL_TAU_SEC } from '../domain/runDisplay.ts';

// D0102 で足したもの（どれもパネルの変数だけで持ち、拡張へは送らず、保存もしない。送る知らせは 1 つ増えて 5 種類）：
// - 動きを止めるボタン（data-keep が motion-stop のボタン。none のページの文字に属性名 data-motion- を書かないよう、data-keep の値で探す）：motionStopped を反転し、図に is-still を付け外しする（CSS が玉と光の面を隠し、塗りの transition を外す）。
//   止めた印は描き直し・実行の選び替え・設定が none の描き直しをまたいで残り、パネルを作り直すと戻る。止めているあいだは戻る矢印も光らせない。
//   動きを減らす設定（OS）のあいだはボタンを hidden にする（change の知らせか、次の描き直しで合わせる）。
// - 玉の位置：描き直しの前に玉の動きの currentTime を取り、同じ実行で同じ段（data-train）なら、新しい玉に入れて続きから走らせる（getAnimations が無ければ何もしない）。
// - 塗る量：[data-fill]（経過の秒の基準）を 1 秒ごとの数え上げ（paint）で数え、domain/runDisplay.ts と同じ式で stroke-dasharray を置き直す。
// - 読み上げ：描き直しごとに一覧の行（data-done・data-alert・data-name）を見比べ、失敗で終わった行を role="alert" の欄へ、新しく始まった行を role="log" の欄へ textContent で入れる。
//   最初の描き直し（開いた直後）は覚えるだけ。
// - 「表示の設定」のボタン（data-display-settings）：{ type: 'openDisplaySettings' } を送る（値は持たない）。
// D0111 で足したもの（送る知らせの種類は増えない）：
// - 隠して、また見せたとき：パネルを隠すとページは捨てられ、見せると開いたときの HTML から作り直される（文書をエディタで開いて戻るときも同じ）。
//   見ていた画面・タブ・絞り込み・くわしい情報の開け閉め・書きかけの「直してほしい点」を vscode.setState に残し、作り直したときに戻す
//   （パネルを閉じると消える。ファイルには書かない）。書きかけは、同じ識別子の確認にだけ戻す。
// - 画面（data-screen の entry＝入口・run＝実行の画面）：始めは HTML の data-start。あとは人が押したときだけ替わり、描き直しでは替えない。
//   入口で行（data-open-run）を押すと、その実行がもう選ばれていればすぐ移る。違えば selectRun を送り、その実行の中身が届いた描き直しで移る（前の実行の中身を見せない）。
//   「実行の一覧」（data-open-entry）で入口に戻る。移ったら見出し（data-screen-title）に焦点を移す。拡張からの openRun（作業台から流したとき）でも実行の画面に移る。
// - 詳細のタブ：人が押すまでは HTML の data-detail-default（道のりが作れれば now、無ければ diagram）。入口から開いたときは now から見せる。
// - 「くわしい情報」（data-more）の開け閉めを、描き直しをまたいで保つ。
// - 続けて動くものを 1 つにする：「図と出力」を見ているあいだは、道のりの玉を隠す（.track に is-quiet）。止めるボタンは道のりと図の両方に効く。
export const PANEL_SCRIPT = `
(function () {
  const vscode = acquireVsCodeApi();
  const root = document.querySelector('.root');
  const FLASH_MS = 1400;
  // 塗る量の曲線（domain/runDisplay.ts の定数と式を、ここへ文字で埋める。曲線の定義は 1 か所）
  const FILL_MIN = ${FILL_MIN};
  const FILL_MAX = ${FILL_MAX};
  const FILL_TAU_SEC = ${FILL_TAU_SEC};
  const LOG_MAX = 20;
  let motionStopped = false;
  let runMemo = {};
  let seenRuns = {};
  let announced = false;
  let picked = null;
  let pickedLog = null;
  let baseMs = Date.now();
  let timerId = null;
  let loopMemo = null;
  let flashMemo = {};
  let filterText = '';
  let listTab = 'all';
  let detailTab = null;
  let screen = null;
  let opening = null;
  let moreOpen = false;
  let scrollMemo = {};
  let composing = false;
  let pendingHtml = null;
  let shownRun = null;
  let artPicked = null;
  let artShown = null;
  let artReveal = false;
  const ZOOM_MIN = 50;
  const ZOOM_MAX = 200;
  const ZOOM_STEP = 10;
  let zoom = 100;
  // 確認待ちの帯の返事の状態（D0079。パネルの中だけで持ち、保存しない）：choose（最初の 3 つのボタン）・revise（修正の入力）・confirm（中止の確かめ）・sent（送った）
  const REPLY_MAX = 1000;
  const REPLY_BAD = /(?![\\n\\t])[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}]/u;
  let replyMode = 'choose';
  let replyText = '';
  let replyId = null;
  let replyBefore = 'choose';
  let seenFile = false;
  let kept = null;
  function recall() {
    const s = typeof vscode.getState === 'function' ? vscode.getState() : null;
    if (!s || typeof s !== 'object') return;
    if (s.screen === 'entry' || s.screen === 'run') screen = s.screen;
    if (typeof s.tab === 'string') detailTab = s.tab;
    if (typeof s.list === 'string') listTab = s.list;
    if (typeof s.filter === 'string') filterText = s.filter;
    moreOpen = s.more === true;
    if (s.draft && typeof s.draft.id === 'string' && typeof s.draft.text === 'string') kept = s.draft;
  }
  function remember() {
    if (typeof vscode.setState !== 'function') return;
    vscode.setState({
      screen: screen,
      tab: detailTab,
      list: listTab,
      filter: filterText,
      more: moreOpen,
      draft: replyMode === 'revise' ? { id: replyId, text: replyText } : kept,
    });
  }
  function fmt(sec) {
    const t = isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, '0');
    return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  }
  const COUNTING = '[data-elapsed],[data-quiet],[data-fill]';
  function fillAt(sec) {
    const s = isFinite(sec) && sec > 0 ? sec : 0;
    return Math.min(FILL_MIN + (FILL_MAX - FILL_MIN) * (1 - Math.exp(-s / FILL_TAU_SEC)), FILL_MAX * (1 - Number.EPSILON));
  }
  function wholeNumber(raw, min) {
    if (raw === null || !/^\\d+$/.test(raw)) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= min ? n : null;
  }
  function paint() {
    const dt = Math.max(0, Math.floor((Date.now() - baseMs) / 1000));
    root.querySelectorAll('[data-elapsed]').forEach(function (el) {
      const raw = el.getAttribute('data-elapsed');
      if (raw === null || !/^-?\\d+(\\.\\d+)?$/.test(raw)) return;
      el.textContent = fmt(Number(raw) + dt);
    });
    root.querySelectorAll('[data-fill]').forEach(function (el) {
      const raw = el.getAttribute('data-fill');
      if (raw === null || !/^\\d+$/.test(raw)) return;
      el.setAttribute('stroke-dasharray', Math.round(fillAt(Number(raw) + dt) * 10000) / 100 + ' 100');
    });
    root.querySelectorAll('[data-quiet]').forEach(function (el) {
      const quiet = wholeNumber(el.getAttribute('data-quiet'), 0);
      const after = wholeNumber(el.getAttribute('data-stale-after'), 1);
      if (quiet === null || after === null) return;
      if (quiet + dt >= after) el.classList.add('is-stale');
    });
  }
  function stopTimer() {
    if (timerId !== null) { clearInterval(timerId); timerId = null; }
  }
  function startTimer() {
    stopTimer();
    if (document.visibilityState === 'hidden') return;
    if (root.querySelectorAll(COUNTING).length === 0) return;
    paint();
    timerId = setInterval(paint, 1000);
  }
  function reducedMotion() {
    return typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function flashOn(l, elapsed) {
    l.classList.add('is-new');
    if (typeof l.getAnimations !== 'function') return;
    l.getAnimations({ subtree: true }).forEach(function (a) { a.currentTime = elapsed; });
  }
  function pressedRun() {
    const pressed = root.querySelector('button[data-run][aria-pressed="true"]');
    return pressed ? pressed.getAttribute('data-run') : null;
  }
  function markNewLoops() {
    const counts = {};
    root.querySelectorAll('[data-loop]').forEach(function (l) {
      counts[l.getAttribute('data-loop')] = Number(l.getAttribute('data-count')) || 0;
    });
    const pressed = pressedRun();
    const run = pressed === null ? '' : pressed;
    const sameRun = loopMemo !== null && loopMemo.run === run;
    if (!sameRun) flashMemo = {};
    const now = Date.now();
    if (!reducedMotion() && !motionStopped) {
      root.querySelectorAll('[data-loop]').forEach(function (l) {
        const id = l.getAttribute('data-loop');
        if (sameRun && id in loopMemo.counts && counts[id] > loopMemo.counts[id]) {
          flashMemo[id] = now;
          flashOn(l, 0);
        } else if (id in flashMemo) {
          const age = now - flashMemo[id];
          if (age < FLASH_MS) flashOn(l, age);
          else delete flashMemo[id];
        }
      });
    }
    loopMemo = { run: run, counts: counts };
  }
  // 見えている出力の欄（隠れた段ごとの欄は数えない）
  function visibleTerminal() {
    return Array.from(root.querySelectorAll('.terminal')).find(function (t) { return t.closest('[hidden]') === null; }) || null;
  }
  function nearBottom(el) { return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40; }
  function follow(wasNear) { const t = visibleTerminal(); if (t && wasNear) t.scrollTop = t.scrollHeight; }
  // 枠の中の段の節（data-logpick）を押すと、右の欄がその段のログに替わる。選びはこの変数だけで持ち、拡張へは送らず、保存もしない。
  function applyLogPick() {
    const nodes = Array.from(root.querySelectorAll('[data-logpick]'));
    if (pickedLog !== null && !nodes.some(function (g) { return g.getAttribute('data-logpick') === pickedLog; })) pickedLog = null;
    nodes.forEach(function (g) {
      const on = g.getAttribute('data-logpick') === pickedLog;
      g.setAttribute('aria-pressed', on ? 'true' : 'false');
      g.classList.toggle('is-picked', on);
    });
    root.querySelectorAll('[data-log-for]').forEach(function (s) {
      s.hidden = s.getAttribute('data-log-for') !== pickedLog;
    });
    root.querySelectorAll('.pane-output').forEach(function (s) {
      if (!s.hasAttribute('data-log-for')) s.hidden = pickedLog !== null;
    });
  }
  function togglePickLog(g) {
    const id = g.getAttribute('data-logpick');
    pickedLog = pickedLog === id ? null : id;
    picked = null;
    applyPick();
  }
  function applyPick() {
    const nodes = Array.from(root.querySelectorAll('[data-reasons]'));
    if (picked !== null && !nodes.some(function (g) { return g.getAttribute('data-reasons') === picked; })) picked = null;
    const pickedNode = nodes.find(function (g) { return g.getAttribute('data-reasons') === picked; });
    const loopId = pickedNode ? pickedNode.getAttribute('data-reasons-loop') : null;
    nodes.forEach(function (g) {
      const on = g === pickedNode;
      g.setAttribute('aria-pressed', on ? 'true' : 'false');
      g.classList.toggle('is-picked', on);
    });
    root.querySelectorAll('[data-loop]').forEach(function (l) {
      l.classList.toggle('is-picked', loopId !== null && l.getAttribute('data-loop') === loopId);
    });
    root.querySelectorAll('[data-reasons-for]').forEach(function (s) {
      s.hidden = s.getAttribute('data-reasons-for') !== picked;
    });
    applyLogPick();
  }
  function togglePick(g) {
    const id = g.getAttribute('data-reasons');
    picked = picked === id ? null : id;
    pickedLog = null;
    applyPick();
  }

  // ---- 画面・絞り込み・タブ（パネルの中だけ） ----
  function currentTab() {
    if (detailTab !== null) return detailTab;
    const tabs = root.querySelector('.detail-tabs');
    return tabs ? tabs.getAttribute('data-detail-default') : 'diagram';
  }
  function applyScreen() {
    const app = root.querySelector('.app');
    if (screen === null) screen = app && app.getAttribute('data-start') === 'entry' ? 'entry' : 'run';
    root.querySelectorAll('[data-screen]').forEach(function (s) { s.hidden = s.getAttribute('data-screen') !== screen; });
    root.querySelectorAll('[data-more-body]').forEach(function (b) { b.hidden = !moreOpen; });
    root.querySelectorAll('button[data-more]').forEach(function (b) { b.setAttribute('aria-expanded', moreOpen ? 'true' : 'false'); });
  }
  // 行（rows）を test で出し分け、中の行が全部隠れた見出しも隠す。1 つも残らなければ note を見せる
  function sift(rows, heads, test, note) {
    let shown = 0;
    root.querySelectorAll(rows).forEach(function (li) {
      const on = test(li);
      li.hidden = !on;
      if (on) shown += 1;
    });
    root.querySelectorAll(heads).forEach(function (s) {
      s.hidden = !Array.from(s.querySelectorAll(rows)).some(function (li) { return !li.hidden; });
    });
    const empty = root.querySelector(note);
    if (empty) empty.hidden = shown > 0;
  }
  function applyUi() {
    applyScreen();
    const input = root.querySelector('input[data-keep="filter"]');
    if (input && input.value !== filterText) input.value = filterText;
    root.querySelectorAll('button[data-list-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-list-tab') === listTab ? 'true' : 'false');
    });
    const needle = filterText.trim().toLowerCase();
    sift('li[data-group]', 'section[data-group]', function (li) {
      return needle === '' || ['data-name', 'data-sid', 'data-branch'].some(function (a) {
        return (li.getAttribute(a) || '').toLowerCase().indexOf(needle) !== -1;
      });
    }, '.run-empty');
    sift('li[data-entry]', 'section[data-entry-group]', function (li) {
      return listTab === 'all' || li.getAttribute('data-entry') === listTab;
    }, '[data-entry-empty]');
    const tab = currentTab();
    root.querySelectorAll('button[data-detail-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-detail-tab') === tab ? 'true' : 'false');
    });
    root.querySelectorAll('[data-detail-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-detail-panel') !== tab;
    });
    applyPick();
    applyArtifacts();
    applyReply();
    applyMotion();
  }

  // ---- 入口と実行の画面の行き来 ----
  function focusTitle() {
    const title = Array.from(root.querySelectorAll('[data-screen-title]')).find(function (e) { return e.getAttribute('data-screen-title') === screen; });
    if (title) title.focus();
  }
  function setScreen(next) {
    screen = next;
    opening = null;
    if (next === 'run') detailTab = null;
    delete scrollMemo.page;
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    remember();
  }
  function goTo(next) {
    captureScroll();
    setScreen(next);
    applyUi();
    restoreScroll();
    revealArtRow();
    focusTitle();
  }
  function openRun(key) {
    if (key === pressedRun()) { goTo('run'); return; }
    opening = key;
    vscode.postMessage({ type: 'selectRun', id: key });
  }

  // ---- 確認待ちの帯の返事（承認・修正を依頼・中止） ----
  // 識別子（data-reply-id）が同じ描き直しなら、押した状態と入力中の文字を保つ。識別子が替わる・帯が無くなると最初に戻す。
  // 送ったあと、サーバーが返事のファイルを見た（data-reply-sent=1）のに消えた（0）描き直しは、本体が断った印として最初に戻す。
  function replyValid() {
    const t = replyText.trim();
    if (t === '' || REPLY_BAD.test(replyText)) return false;
    return Array.from(t).length <= REPLY_MAX;
  }
  function applyReply() {
    const notice = root.querySelector('[data-reply-id]');
    if (!notice) {
      replyMode = 'choose';
      replyText = '';
      replyId = null;
      seenFile = false;
      return;
    }
    const id = notice.getAttribute('data-reply-id');
    const sent = notice.getAttribute('data-reply-sent') === '1';
    if (id !== replyId) {
      replyId = id;
      replyMode = 'choose';
      replyText = '';
      seenFile = false;
      if (kept !== null && kept.id === id) {
        replyMode = 'revise';
        replyText = kept.text;
        kept = null;
      }
    }
    if (sent) {
      replyMode = 'sent';
      seenFile = true;
    } else if (seenFile) {
      replyMode = 'choose';
      replyText = '';
      seenFile = false;
    }
    root.querySelectorAll('[data-reply-pane]').forEach(function (p) {
      p.hidden = p.getAttribute('data-reply-pane') !== replyMode;
    });
    const area = root.querySelector('textarea[data-keep="reply-feedback"]');
    if (area && area.value !== replyText) area.value = replyText;
    root.querySelectorAll('button[data-reply="revise-send"]').forEach(function (b) { b.disabled = !replyValid(); });
  }
  function onReply(kind) {
    if (replyMode === 'sent') return;
    if (replyMode === 'choose' && kind === 'approve') {
      replyBefore = 'choose';
      replyMode = 'sent';
      vscode.postMessage({ type: 'reply', action: 'approve' });
    } else if (replyMode === 'choose' && kind === 'revise-open') {
      replyMode = 'revise';
    } else if (replyMode === 'choose' && kind === 'quit-open') {
      replyMode = 'confirm';
    } else if ((replyMode === 'revise' || replyMode === 'confirm') && kind === 'back') {
      replyMode = 'choose';
      replyText = '';
    } else if (replyMode === 'revise' && kind === 'revise-send' && replyValid()) {
      replyBefore = 'revise';
      replyMode = 'sent';
      vscode.postMessage({ type: 'reply', action: 'revise', feedback: replyText.trim() });
    } else if (replyMode === 'confirm' && kind === 'quit-send') {
      replyBefore = 'choose';
      replyMode = 'sent';
      vscode.postMessage({ type: 'reply', action: 'quit' });
    } else {
      return;
    }
    applyReply();
    remember();
    if (replyMode === 'revise') {
      const area = root.querySelector('textarea[data-keep="reply-feedback"]');
      if (area) area.focus();
    }
  }

  // ---- 成果物のタブ（選びと、選んだ行へ寄せること） ----
  // 名前で要素を探すときは、属性の値を getAttribute で取って === で比べる（セレクタに名前を連ねない）。
  function artRows() {
    return Array.from(root.querySelectorAll('button[data-art-pick]'));
  }
  function selectedArtRow() {
    return artRows().find(function (r) { return r.getAttribute('aria-pressed') === 'true'; }) || null;
  }
  function artFrame(name) {
    const preview = Array.from(root.querySelectorAll('[data-art-preview]')).find(function (p) { return p.getAttribute('data-art-preview') === name; });
    return preview ? preview.querySelector('.art-body') : null;
  }
  function applyArtifacts() {
    const art = root.querySelector('.art');
    if (!art) return;
    const rows = artRows();
    let name = art.getAttribute('data-art-default');
    if (artPicked !== null) {
      const row = rows.find(function (r) { return r.getAttribute('data-art-pick') === artPicked; });
      if (row && !row.disabled) name = artPicked;
      else artPicked = null;
    }
    rows.forEach(function (r) {
      const on = name !== null && !r.disabled && r.getAttribute('data-art-pick') === name;
      r.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-art-preview]').forEach(function (p) {
      p.hidden = name === null || p.getAttribute('data-art-preview') !== name;
    });
    if (name === artShown) return;
    artShown = name;
    delete scrollMemo.artifact;
    const frame = name === null ? null : artFrame(name);
    if (frame) { frame.scrollTop = 0; frame.scrollLeft = 0; }
    artReveal = true;
  }
  function revealArtRow() {
    if (!artReveal || !root.querySelector('.art')) return;
    const list = root.querySelector('[data-scroll="artifact-list"]');
    if (!list || list.closest('[hidden]') !== null) return;
    artReveal = false;
    const row = selectedArtRow();
    if (!row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = Math.min(top, bottom - list.clientHeight);
  }

  // ---- スクロール位置・焦点の保持 ----
  function visibleScrollers() {
    return Array.from(root.querySelectorAll('[data-scroll]')).filter(function (el) { return el.closest('[hidden]') === null; });
  }
  function captureScroll() {
    visibleScrollers().forEach(function (el) {
      scrollMemo[el.getAttribute('data-scroll')] = { name: el.getAttribute('data-scroll-name'), top: el.scrollTop, left: el.scrollLeft, end: nearBottom(el) };
    });
    if (typeof window.scrollY === 'number') scrollMemo.page = { top: window.scrollY, left: window.scrollX || 0 };
  }
  // 出力は、初めて見せるときと、末尾を見ていたときは、末尾へ寄せる（隠れている間は高さが 0 で、末尾を追えないため）
  function restoreScroll() {
    visibleScrollers().forEach(function (el) {
      const name = el.getAttribute('data-scroll');
      const m = scrollMemo[name];
      const same = m !== undefined && m.name === el.getAttribute('data-scroll-name');
      if (name === 'output' && (!same || m.end)) el.scrollTop = el.scrollHeight;
      else if (same) { el.scrollTop = m.top; el.scrollLeft = m.left; }
    });
    if (scrollMemo.page && typeof window.scrollTo === 'function') window.scrollTo(scrollMemo.page.left, scrollMemo.page.top);
  }
  function focusKey() {
    const active = document.activeElement;
    if (!active || typeof active.closest !== 'function') return null;
    const el = active.closest('[data-keep],[data-run],[data-reasons],[data-logpick]');
    if (!el) return null;
    const attr = el.hasAttribute('data-keep') ? 'data-keep' : el.hasAttribute('data-run') ? 'data-run' : el.hasAttribute('data-reasons') ? 'data-reasons' : 'data-logpick';
    const key = { attr: attr, value: el.getAttribute(attr), start: null, end: null };
    if (typeof el.selectionStart === 'number') { key.start = el.selectionStart; key.end = el.selectionEnd; }
    return key;
  }
  // 戻す先が隠れたプレビューの中・押せない行（その成果物が「まだない」になった）のときは、focus が効かず焦点が body に落ちる。
  // 成果物の data-keep（art- で始まる）に限り、見えているプレビューの枠（無ければ選んだ行）へ移す。
  function focusTarget(again, key) {
    const lost = again.closest('[hidden]') !== null || again.disabled;
    if (!lost || key.attr !== 'data-keep' || String(key.value).indexOf('art-') !== 0) return again;
    const frame = artShown === null ? null : artFrame(artShown);
    return frame || selectedArtRow() || again;
  }
  function restoreFocus(key) {
    if (key === null) return;
    const again = Array.from(root.querySelectorAll('[' + key.attr + ']')).find(function (n) { return n.getAttribute(key.attr) === key.value; });
    if (!again) return;
    const target = focusTarget(again, key);
    target.focus();
    if (target === again && key.start !== null && typeof again.setSelectionRange === 'function') again.setSelectionRange(key.start, key.end);
  }

  // ---- 図の拡大縮小（倍率はここだけで持つ。拡張へは送らず、保存もしない） ----
  function applyZoom() {
    const svg = root.querySelector('svg.flow');
    if (svg) {
      const vb = (svg.getAttribute('viewBox') || '').split(/\\s+/);
      const base = Number(vb[2]);
      if (base > 0) svg.setAttribute('width', String(Math.round(base * zoom) / 100));
    }
    const reset = root.querySelector('button[data-zoom="reset"]');
    if (reset) {
      reset.textContent = zoom + '%';
      reset.setAttribute('aria-label', '図の大きさを 100% に戻す（今 ' + zoom + '%）');
    }
  }
  function setZoom(next) {
    zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    applyZoom();
  }

  // ---- 動きを止める・動きを減らす（止めた印はこの変数だけで持つ。拡張へは送らず、保存もしない） ----
  function applyMotion() {
    const reduced = reducedMotion();
    root.querySelectorAll('svg.flow,.track').forEach(function (g) { g.classList.toggle('is-still', motionStopped); });
    root.querySelectorAll('.track').forEach(function (g) { g.classList.toggle('is-quiet', currentTab() === 'diagram'); });
    root.querySelectorAll('button[data-keep]').forEach(function (b) {
      if (b.getAttribute('data-keep') !== 'motion-stop') return;
      b.setAttribute('aria-pressed', motionStopped ? 'true' : 'false');
      b.textContent = motionStopped ? '動きを戻す' : '動きを止める';
      b.hidden = reduced;
    });
  }
  // 玉の動きの進み（currentTime）。描き直しで玉の要素が入れ替わっても、同じ実行の同じ段なら続きから走らせる。
  // 玉は図と道のりに 1 つずつあり、見えているほうだけが動いている。どちらの玉かと段の名前を覚える。
  function trainKey(t) { return (t.closest('.track') ? 'track ' : 'flow ') + t.getAttribute('data-train'); }
  function trainTime() {
    if (motionStopped || reducedMotion()) return null;
    const memo = {};
    root.querySelectorAll('line.train').forEach(function (t) {
      if (typeof t.getAnimations !== 'function') return;
      const a = t.getAnimations()[0];
      if (a && a.currentTime !== null && a.currentTime !== undefined) memo[trainKey(t)] = a.currentTime;
    });
    return memo;
  }
  function restoreTrain(memo, sameRun) {
    if (memo === null || !sameRun || motionStopped || reducedMotion()) return;
    root.querySelectorAll('line.train').forEach(function (t) {
      if (typeof t.getAnimations !== 'function' || !Object.prototype.hasOwnProperty.call(memo, trainKey(t))) return;
      t.getAnimations().forEach(function (a) { a.currentTime = memo[trainKey(t)]; });
    });
  }

  // ---- 読み上げ（見えない欄へ textContent で入れる。HTML として読まない） ----
  // 不合格の知らせ（role="alert"）：前の描き直しで終わっていなかった行が、失敗で終わったとき 1 回だけ。
  // 新しい実行の履歴（role="log"）：見たことのない行で、終わっていないものだけ、末尾に 1 行足す（20 行まで）。最初の描き直しは覚えるだけ。
  function announceRuns() {
    // 欄は属性の有無で探し、値は getAttribute で比べる（セレクタに値を連ねない）
    let alertBox = null;
    let logBox = null;
    document.querySelectorAll('[data-live]').forEach(function (box) {
      const kind = box.getAttribute('data-live');
      if (kind === 'alert') alertBox = box;
      if (kind === 'log') logBox = box;
    });
    const alerts = [];
    const fresh = [];
    const now = {};
    root.querySelectorAll('li[data-group]').forEach(function (li) {
      const btn = li.querySelector('button[data-run]');
      if (!btn) return;
      const id = btn.getAttribute('data-run');
      const name = li.getAttribute('data-name') || '';
      const done = li.hasAttribute('data-done');
      const word = li.getAttribute('data-alert');
      const known = Object.prototype.hasOwnProperty.call(runMemo, id);
      if (announced) {
        if (known && !runMemo[id] && done && word) alerts.push(name + '：' + word);
        if (!Object.prototype.hasOwnProperty.call(seenRuns, id) && !done) fresh.push(name);
      }
      seenRuns[id] = true;
      now[id] = done;
    });
    runMemo = now;
    announced = true;
    if (alertBox && alerts.length > 0) alertBox.textContent = alerts.join('、');
    if (logBox) {
      fresh.forEach(function (name) {
        const p = document.createElement('p');
        p.textContent = '新しい実行：' + name;
        logBox.appendChild(p);
        while (logBox.children.length > LOG_MAX) logBox.removeChild(logBox.firstChild);
      });
    }
  }

  // ---- 描き直し ----
  function applyRender(html) {
    let wasNear = nearBottom(visibleTerminal());
    captureScroll();
    const before = shownRun;
    const key = focusKey();
    const train = trainTime();
    root.innerHTML = html;
    baseMs = Date.now();
    shownRun = pressedRun();
    const arrived = opening !== null && opening === shownRun;
    if (arrived) setScreen('run');
    if (before !== shownRun) {
      delete scrollMemo.diagram;
      delete scrollMemo.output;
      delete scrollMemo.gantt;
      delete scrollMemo.page;
      delete scrollMemo.artifact;
      delete scrollMemo['artifact-list'];
      delete scrollMemo.detail;
      delete scrollMemo.now;
      delete scrollMemo['now-side'];
      delete scrollMemo['panel-artifacts'];
      delete scrollMemo['panel-tools'];
      delete scrollMemo['tools-table'];
      artPicked = null;
      artShown = null;
      wasNear = true;
    }
    applyUi();
    applyZoom();
    restoreTrain(train, before === shownRun);
    announceRuns();
    kept = null;
    restoreScroll();
    revealArtRow();
    markNewLoops();
    startTimer();
    if (arrived) focusTitle();
    else restoreFocus(key);
    follow(wasNear);
  }
  function endComposition(event) {
    composing = false;
    const t = event && event.target;
    if (t && typeof t.matches === 'function' && t.matches('input[data-keep="filter"]')) filterText = t.value;
    if (t && typeof t.matches === 'function' && t.matches('textarea[data-keep="reply-feedback"]')) replyText = t.value;
    remember();
    if (pendingHtml !== null) {
      const html = pendingHtml;
      pendingHtml = null;
      applyRender(html);
    } else {
      applyUi();
    }
  }
  window.addEventListener('message', function (event) {
    const msg = event.data;
    if (msg && msg.type === 'replyRefused') {
      // 拡張が返事を書けなかった：押す前の状態（最初か修正の入力）に戻し、もう一度答えられるようにする
      if (replyMode === 'sent') {
        replyMode = replyBefore;
        seenFile = false;
        applyReply();
      }
      return;
    }
    if (msg && msg.type === 'openRun') { goTo('run'); return; }
    if (!msg || msg.type !== 'render' || typeof msg.html !== 'string') return;
    if (composing) { pendingHtml = msg.html; return; }
    applyRender(msg.html);
  });
  function switchTab(change) {
    captureScroll();
    change();
    remember();
    applyUi();
    restoreScroll();
    revealArtRow();
  }
  root.addEventListener('click', function (event) {
    const target = event.target;
    const button = target.closest('button[data-artifact]');
    if (button && !button.disabled) vscode.postMessage({ type: 'openArtifact', name: button.getAttribute('data-artifact') });
    const pick = target.closest('button[data-art-pick]');
    if (pick && !pick.disabled) switchTab(function () { artPicked = pick.getAttribute('data-art-pick'); });
    const run = target.closest('button[data-run]');
    if (run) vscode.postMessage({ type: 'selectRun', id: run.getAttribute('data-run') });
    const listBtn = target.closest('button[data-list-tab]');
    if (listBtn) switchTab(function () { listTab = listBtn.getAttribute('data-list-tab'); });
    const detailBtn = target.closest('button[data-detail-tab]');
    if (detailBtn) switchTab(function () { detailTab = detailBtn.getAttribute('data-detail-tab'); });
    const row = target.closest('[data-open-run]');
    if (row) openRun(row.getAttribute('data-open-run'));
    if (target.closest('button[data-open-entry]')) goTo('entry');
    if (target.closest('button[data-more]')) { moreOpen = !moreOpen; remember(); applyScreen(); }
    const replyBtn = target.closest('button[data-reply]');
    if (replyBtn && !replyBtn.disabled) onReply(replyBtn.getAttribute('data-reply'));
    const keepBtn = target.closest('button[data-keep]');
    if (keepBtn && keepBtn.getAttribute('data-keep') === 'motion-stop') {
      motionStopped = !motionStopped;
      applyMotion();
    }
    const settingsBtn = target.closest('button[data-display-settings]');
    if (settingsBtn) vscode.postMessage({ type: 'openDisplaySettings' });
    const zoomBtn = target.closest('button[data-zoom]');
    if (zoomBtn) {
      const kind = zoomBtn.getAttribute('data-zoom');
      setZoom(kind === 'in' ? zoom + ZOOM_STEP : kind === 'out' ? zoom - ZOOM_STEP : 100);
    }
    const node = target.closest('[data-reasons]');
    const logNode = target.closest('[data-logpick]');
    if (logNode) togglePickLog(logNode);
    else if (node) togglePick(node);
    else if (target.closest('[data-node]')) { pickedLog = null; applyPick(); }
  });
  root.addEventListener('wheel', function (event) {
    if (!event.ctrlKey && !event.metaKey) return;
    const t = event.target;
    if (!t || typeof t.closest !== 'function' || !t.closest('.pane-diagram')) return;
    event.preventDefault();
    if (event.deltaY < 0) setZoom(zoom + ZOOM_STEP);
    else if (event.deltaY > 0) setZoom(zoom - ZOOM_STEP);
  }, { passive: false });
  root.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const logNode = event.target.closest('[data-logpick]');
    const node = event.target.closest('[data-reasons]');
    if (!logNode && !node) return;
    event.preventDefault();
    if (logNode) togglePickLog(logNode);
    else togglePick(node);
  });
  root.addEventListener('input', function (event) {
    const t = event.target;
    if (!t || typeof t.matches !== 'function') return;
    if (t.matches('textarea[data-keep="reply-feedback"]')) {
      if (composing || event.isComposing) return;
      replyText = t.value;
      applyReply();
      remember();
      return;
    }
    if (!t.matches('input[data-keep="filter"]')) return;
    if (composing || event.isComposing) return;
    filterText = t.value;
    remember();
    applyUi();
  });
  root.addEventListener('compositionstart', function () { composing = true; });
  root.addEventListener('compositionend', endComposition);
  root.addEventListener('focusout', function (event) {
    if (composing && event.target && typeof event.target.matches === 'function' && event.target.matches('input[data-keep="filter"],textarea[data-keep="reply-feedback"]')) endComposition(event);
  });
  root.addEventListener('animationend', function (event) {
    const flashing = event.target && event.target.closest ? event.target.closest('.is-new') : null;
    if (!flashing) return;
    flashing.classList.remove('is-new');
    delete flashMemo[flashing.getAttribute('data-loop')];
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') stopTimer();
    else startTimer();
  });
  recall();
  shownRun = pressedRun();
  applyUi();
  applyZoom();
  // OS の「動きを減らす」が途中で変わったら、ボタンを合わせる（change の知らせが無い環境では、次の描き直しで合わせる）
  if (typeof window.matchMedia === 'function') {
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduceQuery && typeof reduceQuery.addEventListener === 'function') reduceQuery.addEventListener('change', applyMotion);
  }
  announceRuns();
  revealArtRow();
  markNewLoops();
  startTimer();
  follow(true);
  vscode.postMessage({ type: 'ready' });
})();
`;
