# Figma の仕様書の手順（/pipe-in）

最初の `record start` の前に1回読む（迷ったら読み直す）。仕様の原本は Figma の仕様書で、`docs/decisions/` の記録はその写し（D0107 から）。直すのは Figma だけで、写しは手で直さない。Figma を読み書きするのは親だけ。段のサブエージェントは、今までどおり手元のファイルだけを使う。

## 始める前

- Figma のファイルの URL は、追跡しない `CLAUDE.local.md` から取る。無ければ人に聞く。URL とファイルのキーは、リポジトリ・記録・commit・PR に書かない（リポジトリは公開）。
- Figma のツール（`use_figma`）を呼ぶ前に、Figma のスキル `figma-use` と `figma-spec` を読む。書いてよいのは、そのファイルの、この機能の仕様書と画面だけ。
- つながらないとき（ツールが無い・認証が切れた・編集できない）は、始めずに止まって人に伝える。途中で切れたときも同じ。人が「ファイルだけで進めて」と答えたときだけ、無人の実行と同じ形（`unattended.md` の `--unsynced`）にする。
- `grep -l '^<!-- Figma に未反映' docs/decisions/*.md` で記録が出たら、先に Figma に入れるかを人に聞く。

## 段ごとにすること

1. **要件定義のあと**：`01_requirements.md` の中身を、決定の記録の形（`docs/development/specs.md` の5つの見出し）で、ページ「仕様」に題 `# Dnnnn <題>` の仕様書として作る。まだ決めていない節は「まだ」と書く。画面の AC があれば、その画面のとなりにも画面の仕様書を置き、AC の ID でつなぐ（機能の仕様書に無い ID は書かない）。
2. **設計のあと**：`02_design.md` から、決めたことと理由・状態遷移の表を仕様書に足す。ファイルの一覧とテストの対応表は 02 にだけ置く。
3. **人に聞くとき**：会話に仕様書へのリンクを書く。人は Figma で直しても、コメントを付けても、会話で答えてもよい。
4. **承認されたら**：下の「読み戻す」をして、`spec-copy` を `--write` なしで流す。人が直した文を `01_requirements.md`（要件）と `02_design.md`（決めたこと・状態遷移）に入れてから、次の段へ進む。
5. **検証のあと**：決めたことの変わった所と「確かめたこと」を仕様書に書き、人に見せる。承認されたら読み戻し、違いを会話に見せてから `--write` で写す。

仕様書を直すときは、`editContent` で変える所だけを置き換える（`setContent` は人の直しとコメントを消すので、作った直後だけ）。

## 読み戻す

`use_figma` で次を流す（`ID` は仕様書の ID）。

```js
const page = await figma.getNodeByIdAsync('ページの ID'); await figma.setCurrentPageAsync(page);
const lines = []; let r;
do { r = await figma.spec.getContent({ specNodeId: 'ID', offset: lines.length }); lines.push(...r.markdown.split('\n').slice(0, r.linesReturned)); } while (r.hasMore);
const raw = lines.join('\n'), text = raw.replace(/\[\/?comment:[^\]]*\]/g, '').replace(/\n+$/, '');
let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
return { sum: h.toString(16).padStart(8, '0'), comments: (raw.match(/\[comment:/g) || []).length, text };
```

- `comments` が 0 でなければ、話が終わっているかを人に聞いてから進む（コメントを勝手に解決しない）。
- `text` を `docs/pipeline/figma_spec.md` にそのまま書き、`python -m pipe_in skill spec-copy <名前> --sum <sum>` を流す。「写し間違い」が出たら、違う所を読み戻し直す。
- 「N 行目」や ID のつながりの問題が出たら、手元でなく Figma を直して、読み戻し直す。
- 前の写しとの違いが出る。人に見せて、よければ `--write` を付けて流す。
