// 実行パネルの表示の値（D0102）：動きの見せ方（RunMotion）とやり直しの見せ方（RunRetry）、設定の値の読み替え、線を塗る量。
// 設定は 2 つ（pipe-in.runMotion・pipe-in.runRetry）。決まった文字と完全に一致したときだけその値で、ほかは既定にする。純粋（時計・vscode・node: を読まない）。

/** いま動いている段への進み方の見せ方：玉が走る・線が満ちる・動きなし。 */
export type RunMotion = 'train' | 'fill' | 'none';
/** 検証で落ちたあとのやり直しの見せ方：矢印と回数（今までの図）・失敗の跡を足す。 */
export type RunRetry = 'arrow' | 'heal';

export interface RunDisplay {
  motion: RunMotion;
  retry: RunRetry;
}

export const DEFAULT_RUN_DISPLAY: RunDisplay = { motion: 'train', retry: 'arrow' };

const MOTIONS: readonly RunMotion[] = ['train', 'fill', 'none'];
const RETRIES: readonly RunRetry[] = ['arrow', 'heal'];

/** 設定の値 → 動きの見せ方。決まった文字と完全に一致しなければ既定（train）。 */
export function parseRunMotion(value: unknown): RunMotion {
  return MOTIONS.find((m) => m === value) ?? DEFAULT_RUN_DISPLAY.motion;
}

/** 設定の値 → やり直しの見せ方。決まった文字と完全に一致しなければ既定（arrow）。 */
export function parseRunRetry(value: unknown): RunRetry {
  return RETRIES.find((r) => r === value) ?? DEFAULT_RUN_DISPLAY.retry;
}

// 線を塗る量の曲線（経過の秒 → 0〜1）。定数と式はここだけに置き、パネルのスクリプトへは文字で埋め込む。
// 経過の目安であって進み具合ではない。0 秒でも少し塗り、いつまでも FILL_MAX に届かない。
export const FILL_MIN = 0.04;
export const FILL_MAX = 0.96;
export const FILL_TAU_SEC = 180;

/** 経過の秒 → 塗る量（FILL_MIN 以上 FILL_MAX 未満）。負・NaN・無限大は 0 秒として読む。 */
export function fillRatio(sec: number): number {
  const s = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const ratio = FILL_MIN + (FILL_MAX - FILL_MIN) * (1 - Math.exp(-s / FILL_TAU_SEC));
  // 秒が大きいと、浮動小数の丸めで FILL_MAX ちょうどになる。いつまでも FILL_MAX に届かないよう、すぐ下で止める
  return Math.min(ratio, FILL_MAX * (1 - Number.EPSILON));
}
