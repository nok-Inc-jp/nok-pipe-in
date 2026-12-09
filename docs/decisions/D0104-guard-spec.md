# D0104 外の命令にあるフックを証明の道具に見せる（plugin/hooks/guard-spec.json）と、検査の道具の写しの確かめを CI に足す

## 目的

D0103 では、フックの中身が別に入れる `pipe-in-gen` にあるため、`tools/kanna_prove.py guard` を流せなかった。新しい版の道具は、仕様に `"command": ["pipe-in-gen", "guard-hook"]` と書くと、外の命令のフックを流して確かめられる。それで、役ごとの書いてよい場所を仕様に書き、本物のフックと全部の入力で突き合わせる。あわせて、道具の写しが控えと同じかの確かめを CI に足す。

### 要求と前提

- UR-01 pipe-in を直す人として、4 つの役（pipe-builder・pipe-judge・pipe-probe・pipe-stage）の書いてよい場所と Bash の絞りが、フックの中身とは別に書いた仕様どおりかを、道具が組み立てた全部の入力で確かめたい。
- UR-02 pipe-in を直す人として、検査の道具の写しを手で直したら CI で落ちてほしい。
- UR-03 プラグインを使う人として、フックの動きは変わらないでほしい。
- 前提：道具の写し（`tools/`）の中身は変えない。`plugin/` の動き（スキル・エージェント・フック）は変えないので、`plugin.json` の版は上げない（D0103 と同じ）。
- 前提：`.github/workflows/ci.yml` は、権限・action の固定を変えず、手順を 1 つ足すだけ。

### 状態の問い

状態を持ち、操作や出来事で移り変わるか

答え：いいえ
理由：足すのは仕様のファイル・テスト・CI の手順だけ。

## 機能要件と受け入れ基準

### 機能要件

- FR-01（UR-01）仕様は、エージェントの本文と文書が約束している場所から書く（フックの中身から書かない）。pipe-builder は `pipes/pipe-in-*/` の `pipe.toml`・`README.md`・`prompts/*.md` と、Bash の `pipe-in-gen list`・`new`・`check` だけ。pipe-judge・pipe-probe は何も書かず Bash も使わない。pipe-stage は、段が開いていないとき何も書かない。
- FR-02（UR-01）`kanna_prove.py guard plugin` の結果を `pytest` で見張る（フックを 2556 回流す。数分）。
- FR-03（UR-02）CI の `python` ジョブで、`pytest -q` のあとに `python tools/kanna_sync.py check` を流す。`CLAUDE.md` の「コマンド」にも同じ行を書く（D0052-AC-11）。

### 受け入れ基準

- D0104-AC-01（FR-03）`tools/kanna_sync.py check` が通る（`test_d0104_ac01_*`）。
- D0104-AC-02（FR-01・FR-02）全部の入力で、仕様と本物のフックの食い違いが、書けなかった決まりの 2 件（下）だけ。仕様の不備は 0（`test_d0104_ac02_*`）。
- D0104-AC-03（FR-01）仕様の役が `agents/` の役と同じ（`test_d0104_ac03_*`）。
- D0104-AC-05（NFR-01）前からあるフックのテスト（`test_guard_hook*.py`・`test_chat_hook.py`）が、書き換えずに通る。
- D0104-AC-04（FR-03）`ci.yml` の run が `CLAUDE.md` のコマンドと食い違わない（`test_D0052_AC_11_*`）。

### 非機能要件

- NFR-01（UR-03）フックの動きは変わらない
  - きっかけ：仕様とテストと CI の手順を足す。
  - 状況：プラグインを有効にした会話で、道具を呼ぶたびに `pipe-in-gen guard-hook` が動く。
  - 応答：`generator/` と `plugin/` の動き（スキル・エージェント・`hooks.json`）は 1 字も変えない。足すのは `plugin/hooks/guard-spec.json`（フックは読まない）だけ。
  - 測り方：`tests/test_guard_hook.py`・`test_guard_hook_input.py`・`test_guard_matrix.py`・`test_chat_hook.py` が、書き換えずに通る。

## 決めたことと理由

- **本物の穴（反例）は 0 件。** 2556 通り（止めるはず 1504・通すはず 968・どちらでもよい 84）のうち、食い違いは次の 2 件だけで、止める側に厳しいだけ（穴ではない）。フックは直していない。
- **仕様に書けなかった決まり：pipe-stage は、段が開いていないとき、読む道具（Read）も止める。** 道具は「書く場所が空の役は、読む道具は通る」としか書けない。そのため `pipe-stage`・`pipe-in:pipe-stage` の Read が、仕様では pass・フックでは deny の食い違いに出る。段が開いている間の書ける範囲（記録の open の段ごとに変わる）も、仕様には書けない（本体の `guard.check_tool` の別のテストが見る）。この 2 件は `tests/test_proofs.py` の `KNOWN_STRICTER` に書き、ほかの食い違いと、通すはずが止まる向き以外は落とす。
- **このため、`kanna_prove.py guard` は CI の手順にせず、`pytest` の中で流す。** 手順にすると、2 件のために毎回赤になる。`pytest` なら、CI の `python` ジョブが同じように流す（`pip install -e '.[dev]'` で `pipe-in-gen` が入る）。
- **`mutate` は使えない。** 道具の `mutate` は、スクリプトの隣に書き換えた写しを置いて流す方式で、仕様に `script` が要る。このフックは Python のパッケージ（`generator/guard_hook.py`）の中にあり、仕様は `command` だけなので、道具が「外の命令のフックは mutate できない」と断る。入れていない。守りを 1 か所ずつ壊して落ちることは、D0103 のテスト（AC-05〜07）で手で確かめてある。
- **`pipe-in-gen` の書き込み先の環境変数の置き場所（`PIPE_IN_PIPES_DIR`）と、前の版の名前のパイプのフォルダは仕様に入れない。** 前者は道具の入力の形に無く、後者は今の約束（`pipe-in-<名前>/`）ではなく前の名前を読むためだけに残してある。
- **`harness_lint.py` の QA04（3 件）が 0 になった。** 残りは QE12（12 件・D0045・D0096 が tags の語を決めている）と QE14（1 件・D0103）。`ACCEPTED_SHOULD` から QA04 を外した。
- 道具の写しを新しい版（控えの版 b97ecb648285）に取り直した。`kanna_sync.py` と `kanna-tools.lock.json` が増えた。

## 対象外・残った課題

- 上の 2 件と、段が開いている間の範囲は、道具が表せない。親（nok-plugins）で、状態つきの役を書けるようにするなら、仕様に足せる。
- リンクの先・環境変数の置き場所・Bash の中の書き込みは範囲の外（D0103 と同じ）。

## 確かめたこと

- `python tools/kanna_prove.py guard plugin`：2556 通り・食い違い 2 件（上の Read）・仕様の不備 0。
- `python tools/harness_lint.py plugin`：必須の外れ 0・推奨の外れ 12（QE12 だけ。前は 15）。
- `python tools/kanna_sync.py check`：写しは控えと同じ。
- `python -m pytest -q tests/test_proofs.py tests/test_ci_workflow.py`：53 件が通った（3 分 13 秒）。
- 全体（`tests/test_proofs.py` を除く）：19418 件が通り、5 件が飛ばされた（4 分 47 秒）。途中で出た 2 件は直した：`test_plugin_distill.py` の `plugin/` のファイルの集まりに `hooks/guard-spec.json` を足し、`test_rename.py` が古い名前を見つけた文を直した。

## 追記：書けなかった決まりの 1 つが書けるようになった

- 道具（nok-plugins の `kanna_prove.py`）に、役の `read: "any"`（読む道具は止めてもよい）が足された。pipe-stage の仕様にこれを書き、上の「食い違い 2 件」は 0 件になった。D0104-AC-02 は、食い違い 0 を確かめる形に締めた（許す食い違いの一覧は消した）。
- 段が開いている間の pipe-stage の書ける範囲（状態つきの範囲）は、今も道具が表せない。本体の `guard.check_tool` のテストが見る。

