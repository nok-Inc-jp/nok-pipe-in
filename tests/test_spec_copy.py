"""Figma で承認した仕様を docs/decisions/ に写す道具 `python -m pipe_in skill spec-copy`（D0107）。

- 読むのは今のフォルダの docs/pipeline/figma_spec.md だけ、書くのは docs/decisions/Dnnnn-<名前>.md だけ
- 旗を付けないと前の写しとの違いを出すだけで、`--write` のときだけ書く
- Figma には触らない（読み書きするのは親の会話）。写し間違いは、Figma の中で計算した値（--sum）と比べて見つける
"""

from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import pytest

from pipe_in import cli
from pipe_in.dev import spec_copy

ROOT = Path(__file__).resolve().parents[1]
SKILL_DIR = ROOT / ".claude" / "skills" / "pipe-in"
HOOK = ROOT / ".claude" / "hooks" / "pipe_in_guard.py"
COMMAND = "python -m pipe_in skill spec-copy"

BODY = """# D0107 見本の仕様

## 目的

見本の目的。

### 要求と前提

- UR-01 持ち主として、見本を見たい。
- 前提：無し
- 状態を持ち、操作や出来事で移り変わるか
  - 答え：いいえ
  - 理由：見本だけ。

## 機能要件と受け入れ基準

- FR-01（UR-01）見本を出す。
  - D0107-AC-01（FR-01）押すと、見本が出る。

### 非機能要件

- 無し

## 決めたことと理由

- 見本。

## 対象外・残った課題

- 無し

## 確かめたこと

- まだ。
"""


@pytest.fixture
def project(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = tmp_path / "proj"
    (root / "docs" / "pipeline").mkdir(parents=True)
    (root / "docs" / "decisions").mkdir()
    monkeypatch.chdir(root)
    return root


def put(project: Path, body: str = BODY) -> str:
    """Figma から読み戻した文を置き、Figma の側で計算した値（のつもり）を返す。"""
    (project / "docs" / "pipeline" / "figma_spec.md").write_text(body, encoding="utf-8")
    return spec_copy.checksum(body)


def copy(*argv: str) -> int:
    return cli.main(["skill", "spec-copy", *argv])


def written(project: Path) -> list[str]:
    return sorted(p.name for p in (project / "docs" / "decisions").iterdir())


# ---- 写し間違いを見つける値 -------------------------------------------------------------------------


def test_値は_Figmaの中で計算した値と同じ():
    """D0107-AC-03: 計算のしかたが Figma の中の JavaScript（FNV-1a の 32 ビット・UTF-16 の並び）と同じ。
    期待の値は、Figma の中で実際に計算したもの。最後の改行と、改行の書き方（CRLF）の違いは数えない。"""
    assert spec_copy.checksum("写し😀") == "a6ab2da4"
    assert spec_copy.checksum("写し😀\n\n") == "a6ab2da4"
    assert spec_copy.checksum("a\r\nb") == spec_copy.checksum("a\nb") != spec_copy.checksum("a b")


def test_値が違えば書かない(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-03: 読み戻した文が Figma の値と 1 文字でも違えば、書かずに止まる（写し間違いを残さない）。"""
    good = put(project)
    put(project, BODY.replace("見本の目的。", "見本の目的", 1))
    assert copy("sample", "--sum", good, "--write") == 1
    assert "写し間違い" in capsys.readouterr().out
    assert written(project) == []


# ---- D0107-AC-03・AC-05: 写しを手で直したら気づく ---------------------------------------------------------


def test_D0107_AC_03_本文を1文字変えるとファイル名と直し方を言う():
    """D0107-AC-03: 写しの本文を 1 文字変える・消す・足すと、ファイルの名前と「Figma で直して、写し直す」を言う。変えなければ何も言わない。"""
    text = spec_copy.with_mark(BODY, "2026-12-24")
    assert spec_copy.copy_problem("D0107-sample.md", text) is None
    assert spec_copy.copy_problem("D0107-sample.md", text.replace("\n", "\r\n")) is None  # 改行の書き方だけの違いは問わない
    for changed in (text.replace("押すと", "おすと", 1), text.replace("見本の目的。", "見本の目的", 1), text + "\n- 足した行\n"):
        problem = spec_copy.copy_problem("D0107-sample.md", changed)
        assert problem and "D0107-sample.md" in problem and "Figma で直して、写し直す" in problem, problem


def test_D0107_AC_03_印の無い記録も気づく():
    """D0107-AC-03: 印ごと消しても（始めから手で書いても）、同じように気づいて、流すコマンドを言う。"""
    problem = spec_copy.copy_problem("D0107-sample.md", BODY)
    assert problem and "D0107-sample.md" in problem and "Figma で直して、写し直す" in problem and COMMAND in problem


def test_D0107_AC_05_D0106までは写さない(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-05: D0106 までの記録は写しにしない（印を求めないし、道具も書かない）。"""
    assert spec_copy.COPY_FROM == 107
    assert spec_copy.copy_problem("D0106-old.md", "# D0106 前の記録\n") is None
    old = BODY.replace("D0107", "D0106")
    assert copy("sample", "--sum", put(project, old), "--write") == 1
    assert "D0107" in capsys.readouterr().out
    assert written(project) == []


# ---- D0107-AC-04・AC-06: 写す ------------------------------------------------------------------------


def test_D0107_AC_06_旗が無ければ違いを見せるだけで_writeで書く(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-06: `--write` が無ければ違いを出すだけで書かない。写し直すときは、前の写しとの違いの行だけが出る。"""
    first = put(project)
    assert copy("sample", "--sum", first) == 0
    assert "まだ書いていない" in capsys.readouterr().out and written(project) == []
    assert copy("sample", "--sum", first, "--write") == 0
    path = project / "docs" / "decisions" / "D0107-sample.md"
    before = path.read_text(encoding="utf-8")
    assert before.startswith(BODY.rstrip("\n")) and spec_copy.copy_problem(path.name, before) is None

    second = put(project, BODY.replace("見本を出す。", "見本を 2 つ出す。"))
    capsys.readouterr()
    assert copy("sample", "--sum", second) == 0
    out = capsys.readouterr().out
    assert "-- FR-01（UR-01）見本を出す。" in out and "+- FR-01（UR-01）見本を 2 つ出す。" in out
    assert "sha256" not in out, "印の行の違いは見せない"
    assert path.read_text(encoding="utf-8") == before
    assert copy("sample", "--sum", second, "--write") == 0
    assert "見本を 2 つ出す。" in path.read_text(encoding="utf-8")


def test_D0107_AC_06_同じ文なら書き直さない(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-06: 本文が同じなら、写した日だけが変わる書き直しをしない。"""
    value = put(project)
    (project / "docs" / "decisions" / "D0107-sample.md").write_text(spec_copy.with_mark(BODY, "2026-01-02"), encoding="utf-8")
    assert copy("sample", "--sum", value, "--write") == 0
    assert "変わりなし" in capsys.readouterr().out
    assert "2026-01-02" in (project / "docs" / "decisions" / "D0107-sample.md").read_text(encoding="utf-8")


def test_D0107_AC_04_IDのつながりが切れた文は写さない(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-04: 決定の記録の検査（ID のつながり）に落ちる文は、書く前に止めて、問題を出す。要求 UR が 1 つも無い文も止める。"""
    broken = BODY.replace("- 前提：無し", "- UR-02 持ち主として、もう 1 つ見たい。\n- 前提：無し")
    assert copy("sample", "--sum", put(project, broken), "--write") == 1
    assert "UR-02" in capsys.readouterr().out
    no_ur = BODY.replace("- UR-01 持ち主として、見本を見たい。\n", "").replace("（UR-01）", "")
    assert copy("sample", "--sum", put(project, no_ur), "--write") == 1
    assert "UR" in capsys.readouterr().out
    assert written(project) == []


def test_D0107_AC_04_同じ番号の別の名前には書かない(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-04: 同じ番号の記録が別の名前であれば止める（番号の重なりを作らない）。"""
    (project / "docs" / "decisions" / "D0107-other.md").write_text("# D0107 別\n", encoding="utf-8")
    assert copy("sample", "--sum", put(project), "--write") == 1
    assert "D0107-other.md" in capsys.readouterr().out
    assert written(project) == ["D0107-other.md"]


# ---- D0107-AC-09: 公開に出る前に止まる ---------------------------------------------------------------

# この検査のファイルも公開するので、見本は文字をつないで作る（tests/test_rules.py の検査に自分が当たらないように）
PRIVATE = {
    "Figma の URL": "https://www.figma" + ".com/design/" + "AbCdEf0123456789/x?node-id=1-2",
    "Figma の画像の URL": "https://example.com/spec/" + "AbCdEf0123456789" + "/image/0a1b?w=1&h=1",
    "メールアドレス": "someone" + "@" + "corp.co.jp",
    "手元のパス（Linux）": "/ho" + "me/jiro/app",
    "手元のパス（macOS）": "/Us" + "ers/hanako/src",
    "手元のパス（Windows）": "C:" + "\\Users\\taro\\work",
}


@pytest.mark.parametrize("what", PRIVATE)
def test_D0107_AC_09_手元の事情が混ざると書かずに行を言う(project: Path, capsys: pytest.CaptureFixture[str], what: str):
    """D0107-AC-09: Figma の URL・メールアドレス・手元のパスのどれかが混ざった本文を写そうとすると、ファイルは変わらず、混ざった行の番号が出る。
    混ざった中身そのものは出さない。"""
    path = project / "docs" / "decisions" / "D0107-sample.md"
    before = spec_copy.with_mark(BODY, "2026-01-02")
    path.write_text(before, encoding="utf-8")
    bad = BODY.replace("- 見本。", f"- 見本。{PRIVATE[what]}", 1)
    line = next(i for i, text in enumerate(bad.splitlines(), 1) if PRIVATE[what] in text)
    assert copy("sample", "--sum", put(project, bad), "--write") == 1
    out = capsys.readouterr().out
    assert f"{line} 行目" in out and PRIVATE[what] not in out
    assert path.read_text(encoding="utf-8") == before


def test_D0107_AC_09_コメントの印が残っていても止まる(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-09: Figma のコメントの印（[comment:…]）が残った文は写さない（まだ話の途中の仕様を出さない）。"""
    bad = BODY.replace("見本の目的。", "[comment:0a1b-2c]見本の目的。[/comment:0a1b-2c]")
    assert copy("sample", "--sum", put(project, bad), "--write") == 1
    assert "5 行目" in capsys.readouterr().out and written(project) == []


def test_D0107_AC_09_ふつうの文は止めない():
    """D0107-AC-09: Figma という言葉・見本のドメインのアドレス・リポジトリの中のパスは止めない。"""
    assert spec_copy.private_lines("Figma の URL は書かない\nfigma.com で開く\ntaro@example.com\n`docs/decisions/`・`~/src/app`") == []


# ---- D0107-AC-08: Figma につながらないとき -----------------------------------------------------------------


def test_D0107_AC_08_値もunsyncedも無ければ断る(project: Path):
    """D0107-AC-08: Figma の値（--sum）を渡さずに写せるのは、`--unsynced` を付けたときだけ。両方は付けられない。"""
    value = put(project)
    for argv in (["sample", "--write"], ["sample", "--sum", value, "--unsynced", "--write"]):
        with pytest.raises(SystemExit, match="pipe-in skill"):
            copy(*argv)
    assert written(project) == []


def test_D0107_AC_08_未反映と記録に残り_あとで写すと消える(project: Path):
    """D0107-AC-08: `--unsynced` で書いた記録には「Figma に未反映」と残り、検査は通る。Figma に入れてから写し直すと、本文が同じでも印が替わる。"""
    value = put(project)
    path = project / "docs" / "decisions" / "D0107-sample.md"
    assert copy("sample", "--unsynced", "--write") == 0
    text = path.read_text(encoding="utf-8")
    assert "Figma に未反映" in text.splitlines()[-1] and spec_copy.copy_problem(path.name, text) is None
    assert copy("sample", "--sum", value, "--write") == 0
    text = path.read_text(encoding="utf-8")
    assert "Figma に未反映" not in text and spec_copy.copy_problem(path.name, text) is None


def test_D0107_AC_08_手順に_会話は止まり無人はファイルで進めると書いてある():
    """D0107-AC-08: スキルの補助ファイル figma.md に、つながらないとき会話は止まって伝えることがあり、unattended.md に `--unsynced` と「Figma に未反映」がある。"""
    path = SKILL_DIR / "figma.md"
    assert path.is_file(), "figma.md がまだ無い"
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if "つながらない" in line]
    assert any("止ま" in line and "伝え" in line for line in lines), lines
    unattended = (SKILL_DIR / "unattended.md").read_text(encoding="utf-8")
    assert "--unsynced" in unattended and "Figma に未反映" in unattended


# ---- 入口の守り ------------------------------------------------------------------------------------


@pytest.mark.parametrize("name", ["../x", "a/b", "..\\x", "Sample", "見本", "", "-x", "x.md"])
def test_名前で置き場所の外を指せない(project: Path, name: str):
    """D0107-AC-04: 名前は英小文字・数字・`-` だけ。ほかの場所を指す名前は断り、何も書かない。"""
    value = put(project)
    with pytest.raises(SystemExit):
        copy(name, "--sum", value, "--write")
    assert written(project) == []


@pytest.mark.parametrize("extra", [["--project", ".."], ["--input", "memo.md"], ["--source", "x"], ["other"]])
def test_読む場所を変える旗は無い(project: Path, extra: list[str]):
    """D0107-AC-04: 読むのは docs/pipeline/figma_spec.md だけ。ほかのファイルを指す旗は無い（allow に入っている入口のため）。"""
    value = put(project)
    with pytest.raises(SystemExit):
        copy("sample", "--sum", value, *extra)


def test_読み戻した文が無ければそう言う(project: Path, capsys: pytest.CaptureFixture[str]):
    """D0107-AC-04: docs/pipeline/figma_spec.md が無ければ、そう言って止まる。"""
    assert copy("sample", "--sum", "00000000") == 1
    assert "figma_spec.md" in capsys.readouterr().out


def test_段のサブエージェントは写せない():
    """D0107-AC-04: 写すのは親の会話だけ。段のサブエージェントの Bash は、フックが今までどおり止める（許す表に足していない）。"""
    spec = importlib.util.spec_from_file_location("pipe_in_guard_for_copy", HOOK)
    guard = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(guard)
    assert "spec-copy" not in HOOK.read_text(encoding="utf-8")
    for agent in ("pipe-in-analyst", "pipe-in-tester", "pipe-in-coder", "pipe-in-verifier", "pipe-in-documenter"):
        payload = {"tool_name": "Bash", "cwd": str(ROOT), "agent_type": agent, "tool_input": {"command": f"{COMMAND} x --unsynced --write"}}
        assert guard.decide(payload, root=str(ROOT)) is not None, agent


def test_計算の式が手順にあり_道具と同じ数を使う():
    """D0107-AC-03: figma.md の JavaScript が、道具と同じ始まりの値と掛ける数を使う（片方だけ直すと、値が合わなくなる）。"""
    path = SKILL_DIR / "figma.md"
    assert path.is_file(), "figma.md がまだ無い"
    text = path.read_text(encoding="utf-8")
    code = re.search(r"```js\n(.*?)```", text, re.S)
    assert code and "0x811c9dc5" in code[1] and "0x01000193" in code[1] and "charCodeAt" in code[1] and "hasMore" in code[1]
    assert COMMAND in text and "docs/pipeline/figma_spec.md" in text
