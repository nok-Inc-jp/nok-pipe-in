// 入口 extension.ts の配線の検査（D0102）：表示の設定を読む・変更で描き直す・描くときに渡す・「表示の設定」の知らせで設定画面を開く。
// extension.ts は vscode を import するので、単体では動かせない。判断を持たない呼び出しの形を、ソースを文字で読んで確かめる（extensionStale.test.ts と同じ形）。
// 設定を変えると開いているパネルが描き直される「動き」は D0102-AC-29（手で。実物の VSCode）。ここで見るのは配線だけ。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { callArgs, withoutComments } from './test/sourceText.ts';

export type WiringId = 'readRunDisplay' | 'onDisplaySettingChange' | 'renderViewBody' | 'renderPanelHtml' | 'openMessage' | 'openCommand' | 'noWrite';

/** 配線で欠けているもの。空なら全部そろっている。 */
export function wiringProblems(source: string): WiringId[] {
  const code = withoutComments(source);
  const problems: WiringId[] = [];
  // 設定の値 2 つを、名前の定数で .get して readRunDisplay( に渡す
  const read = callArgs(code, 'readRunDisplay');
  const motion = /\.get\s*(?:<[^>]*>)?\(\s*SETTING_RUN_MOTION\b/.test(read.join('\n'));
  const retry = /\.get\s*(?:<[^>]*>)?\(\s*SETTING_RUN_RETRY\b/.test(read.join('\n'));
  if (read.length === 0 || !motion || !retry) problems.push('readRunDisplay');
  // 設定の変更の知らせで、当たるときだけ描き直す
  const change = callArgs(code, 'onDisplaySettingChange');
  if (change.length === 0 || !change.some((args) => /\baffectsConfiguration\(/.test(args) && /\brender\(/.test(args))) problems.push('onDisplaySettingChange');
  // 描くときに display を渡す
  for (const name of ['renderViewBody', 'renderPanelHtml'] as const) {
    const calls = callArgs(code, name);
    if (calls.length === 0 || !calls.every((args) => /\bdisplay\b/.test(args))) problems.push(name);
  }
  // パネルからの「表示の設定」の知らせを受ける
  if (!/['"]openDisplaySettings['"]/.test(code)) problems.push('openMessage');
  // 設定画面を開くコマンドと絞り込みは、名前の定数だけを渡す（パネルから来た値を使わない）
  const open = callArgs(code, 'executeCommand').filter((args) => /\bOPEN_SETTINGS_COMMAND\b/.test(args));
  if (open.length !== 1 || !/^\s*OPEN_SETTINGS_COMMAND\s*,\s*DISPLAY_SETTINGS_QUERY\s*$/.test(open[0]!)) problems.push('openCommand');
  // 設定を書かない
  if (/\.update\(|\bConfigurationTarget\b/.test(code)) problems.push('noWrite');
  return problems;
}

const EXTENSION = readFileSync(new URL('./extension.ts', import.meta.url), 'utf8');

const WIRING: readonly (readonly [WiringId, string, string])[] = [
  ['readRunDisplay', 'D0102-AC-03', '設定を SETTING_RUN_MOTION・SETTING_RUN_RETRY の名前で .get( して readRunDisplay( に渡している'],
  ['onDisplaySettingChange', 'D0102-AC-03', 'onDisplaySettingChange( に affectsConfiguration( と render( を渡し、設定が変わったら描き直す'],
  ['renderViewBody', 'D0102-AC-03', 'renderViewBody( の呼び出しが display を受けている'],
  ['renderPanelHtml', 'D0102-AC-03', 'renderPanelHtml( の呼び出しが display を受けている'],
  ['openMessage', 'D0102-AC-23', 'パネルからの openDisplaySettings の知らせを受けている'],
  ['openCommand', 'D0102-AC-23', 'executeCommand( に OPEN_SETTINGS_COMMAND と DISPLAY_SETTINGS_QUERY の定数だけを渡している（知らせの値を使わない）'],
  ['noWrite', 'D0102-AC-23', '設定を書かない（.update( も ConfigurationTarget も無い）'],
];
for (const [id, ac, what] of WIRING) {
  test(`${ac}: extension.ts は ${what}`, () => {
    assert.ok(!wiringProblems(EXTENSION).includes(id), `配線が足りない：${what}、という形が extension.ts に無い`);
  });
}

// ---- 検査そのもの ----

const LINES = {
  read: "  const display = readRunDisplay(vscode.workspace.getConfiguration(SECTION).get<unknown>(SETTING_RUN_MOTION), vscode.workspace.getConfiguration(SECTION).get<unknown>(SETTING_RUN_RETRY));",
  change: "  else if (onDisplaySettingChange((key) => event.affectsConfiguration(key), () => void render())) {}",
  viewBody: "  const message = { type: 'render', html: renderViewBody(view, listView, staleAfterSec, display) };",
  panelHtml: "  created.webview.html = renderPanelHtml(current.view, nonce, current.listView, current.staleAfterSec, current.display);",
  open: "  if (message.type === 'openDisplaySettings') void vscode.commands.executeCommand(OPEN_SETTINGS_COMMAND, DISPLAY_SETTINGS_QUERY);",
};
const sourceWith = (over: Partial<typeof LINES> = {}): string => Object.values({ ...LINES, ...over }).join('\n');

test('D0102-AC-03: 配線の検査そのもの：配線がそろった見本は見逃す（何も見つけない。今のまま通る。守る）', () => {
  assert.deepEqual(wiringProblems(sourceWith()), []);
});

const BROKEN: readonly (readonly [string, Partial<typeof LINES>, WiringId])[] = [
  ['設定を読まない', { read: '  const display = DEFAULT_RUN_DISPLAY;' }, 'readRunDisplay'],
  ['変更で描き直さない', { change: '  else if (event.affectsConfiguration(SETTING_STALE_AFTER)) void render();' }, 'onDisplaySettingChange'],
  ['本体に display を渡さない', { viewBody: "  const message = { type: 'render', html: renderViewBody(view, listView, staleAfterSec) };" }, 'renderViewBody'],
  ['HTML に display を渡さない', { panelHtml: '  created.webview.html = renderPanelHtml(current.view, nonce, current.listView, current.staleAfterSec);' }, 'renderPanelHtml'],
  ['知らせを受けない', { open: '' }, 'openMessage'],
  ['知らせの値で絞り込みを決める', { open: "  if (message.type === 'openDisplaySettings') void vscode.commands.executeCommand(OPEN_SETTINGS_COMMAND, message.query);" }, 'openCommand'],
  ['コマンドを文字で書く', { open: "  if (message.type === 'openDisplaySettings') void vscode.commands.executeCommand(OPEN_SETTINGS_COMMAND, 'pipe-in.run' + message.query);" }, 'openCommand'],
  ['設定を書く', { open: `${LINES.open}\n  await vscode.workspace.getConfiguration(SECTION).update(SETTING_RUN_MOTION, 'fill', vscode.ConfigurationTarget.Global);` }, 'noWrite'],
];
for (const [what, over, id] of BROKEN) {
  test(`D0102-AC-23: 配線の検査そのもの：${what}見本は見つける（${id}）`, () => {
    assert.ok(wiringProblems(sourceWith(over)).includes(id), wiringProblems(sourceWith(over)).join(','));
  });
}
