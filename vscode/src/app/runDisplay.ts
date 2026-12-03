// 実行パネルの表示の設定（D0102）を入口が使う部分。vscode・node: を読まない（入口 extension.ts が値と関数を渡す）。
import { parseRunMotion, parseRunRetry } from '../domain/runDisplay.ts';
import type { RunDisplay } from '../domain/runDisplay.ts';
import { SECTION, SETTING_RUN_MOTION, SETTING_RUN_RETRY } from './names.ts';

/** 設定の値 2 つ（読んだままの unknown）から表示を作る。合わない値は、その設定だけ既定になる。 */
export function readRunDisplay(motion: unknown, retry: unknown): RunDisplay {
  return { motion: parseRunMotion(motion), retry: parseRunRetry(retry) };
}

/**
 * 設定の変更の知らせが pipe-in.runMotion か pipe-in.runRetry に当たるときだけ、描き直しを 1 回呼んで true を返す。
 * affects は VSCode の affectsConfiguration を包んだ関数。2 つが一度に変わっても描き直しは 1 回。
 */
export function onDisplaySettingChange(affects: (key: string) => boolean, rerender: () => void): boolean {
  const hit = [`${SECTION}.${SETTING_RUN_MOTION}`, `${SECTION}.${SETTING_RUN_RETRY}`].filter((key) => affects(key));
  if (hit.length === 0) return false;
  rerender();
  return true;
}
