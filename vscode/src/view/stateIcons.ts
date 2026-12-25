// 状態の印（D0111）：手＝確認待ち、回る矢印＝動いている、チェック＝済み、×＝失敗。道のり・見出しの札で同じ形を使う。
// 色だけに頼らず、形で見分けられるようにする。中身は決まった文字だけで、外から来た文字は入らない。
export type StateIcon = 'hand' | 'spin' | 'check' | 'cross';

const PATHS: Readonly<Record<StateIcon, string>> = {
  hand: 'M7.5 12.5V7a1.5 1.5 0 0 1 3 0v4M10.5 10.5V5a1.5 1.5 0 0 1 3 0v5.5M13.5 10.5V6.5a1.5 1.5 0 0 1 3 0V12M16.5 10a1.5 1.5 0 0 1 3 0v4.5c0 3.8-2.5 6-6 6-2.7 0-4.2-1-5.5-3l-2.9-4a1.5 1.5 0 0 1 2.4-1.8l1 1.3',
  spin: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.5v4h-4',
  check: 'M6 12.5l4 4 8-9',
  cross: 'M7.5 7.5l9 9M16.5 7.5l-9 9',
};

export function stateIcon(kind: StateIcon, cls: string): string {
  return `<svg class="${cls} mk-${kind}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[kind]}"/></svg>`;
}
