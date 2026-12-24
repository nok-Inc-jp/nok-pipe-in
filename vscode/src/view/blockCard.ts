// 作業台のカードの中身（HTML の文字列、純粋）。番号・種類・名前と、注意が要る設定の札だけを出す（D0109）。
// 書ける範囲や SDK の設定は右の欄で見る。外から来た文字は escapeHtml を通す。
import { failKind } from '../domain/pipeCheck.ts';
import { KIND_LABEL, frameOf } from '../domain/pipeModel.ts';
import type { PipeModel, Point, StageModel } from '../domain/pipeModel.ts';
import type { Wire } from '../domain/pipeWires.ts';
import { checkChip } from './checkHtml.ts';
import { escapeHtml as esc } from './escape.ts';

export const REVIEW_LABEL = '人の確認';

/** 出るケーブルが 1 本だけの段か（人の確認を、そのケーブルの上に出せる） */
const oneWayOut = (m: PipeModel, s: StageModel): boolean => s.routes.length === 0 && s.next !== null && !frameOf(m, s);

/** icon はアイコンの SVG（決まった文字だけ） */
export function blockCardHtml(m: PipeModel, s: StageModel, n: number, icon: string): string {
  // 前の段へ戻す判定は、差し戻しのケーブルで見える。自分をやり直す判定にはケーブルが無い
  const again = s.check.on && failKind(m, s) === 'self', why = again ? checkChip(m, s)!.title : '';
  const chips = [
    s.web !== 'off' ? '<span class="chip warn" title="Web を使う段です">web</span>' : '',
    s.bash ? '<span class="chip warn" title="コマンド（Bash）を使う段です">bash</span>' : '',
    s.review && !oneWayOut(m, s) ? `<span class="chip review">${REVIEW_LABEL}</span>` : '',
  ].join('');
  return `<div class="body"><span class="ico k-${s.kind}">${icon}</span>
      <div class="head"><span class="no">${n}</span><span class="kd"${again ? ` title="${esc(why)}"` : ''}>${KIND_LABEL[s.kind]}${again ? '・やり直す' : ''}</span>${chips}</div>
      <span class="lb" title="${esc(s.label)}">${esc(s.label)}</span></div>`;
}

/** 「人の確認」の札を出す、ケーブルの上の点。出さないケーブルなら null */
export function reviewMark(m: PipeModel, w: Wire): Point | null {
  if (w.kind !== 'next') return null;
  const s = m.stages.find((x) => x.id === w.from);
  if (!s || !s.review || !oneWayOut(m, s)) return null;
  const a = w.points[0]!, b = w.points[1]!;
  // ケーブルは下の縁から真下へ出る。そのすぐ下（近いときは、区間の真ん中）
  return { x: a.x, y: a.y + Math.min(26, Math.abs(b.y - a.y) / 2) };
}
