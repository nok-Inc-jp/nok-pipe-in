"""D0105: DS-930 に照らした直し。99_summary.md の AI の利用記録の行と、プラグインの文の足し。

読むのはリポジトリのファイルと tmp_path の記録だけ。SDK・ネットワークは使わない。
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from chat_support import Run, no_sdk, pipe_toml, stage_toml  # noqa: F401

from pipe_in.engine.pipeline import ai_use_lines

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"

LABELS = ["- 終了:", "- モデル:", "- 入力の区分（人が書く）:", "- 採否（人が書く）:", "- 関連 PR（人が書く）:"]


def test_D0105_AC_01_利用記録の行は5つでモデルが無ければ取れません():
    """D0105-AC-01"""
    lines = ai_use_lines("2026-12-18T10:00:00", None)
    assert [x.split(":")[0] + ":" for x in lines] == LABELS
    assert lines[1] == "- モデル: 取れません"
    assert ai_use_lines("t", ["a", "b"])[1] == "- モデル: a, b"
    assert lines[2].rstrip().endswith(":") and lines[3].rstrip().endswith(":") and lines[4].rstrip().endswith(":"), "人が書く欄は空"


@pytest.mark.usefixtures("no_sdk")
def test_D0105_AC_02_会話の道のまとめに利用記録の行がある(tmp_path):
    """D0105-AC-02"""
    r = Run(tmp_path)
    r.ready(pipe_toml(stage_toml("a")))
    r.run_and_finish("a")
    text = (r.run_dir / "99_summary.md").read_text(encoding="utf-8")
    at = text.index("使用量は取れません")
    for label in LABELS:
        assert text.index(label) > at, label
    assert text.index("## 成果物") > text.index(LABELS[-1]), "固定の見出しの前（先頭の箇条書き）に置く"


def _section(path: str, head: str) -> str:
    text = (PLUGIN / path).read_text(encoding="utf-8")
    i = text.index(head)
    j = text.find("\n## ", i + len(head))
    return text[i : j if j != -1 else len(text)]


def test_D0105_AC_03_pipe_liveの前提に入れる情報の区分がある():
    """D0105-AC-03"""
    assert "機密性" in _section("skills/pipe-live/SKILL.md", "## 0. 前提を確かめる")


def test_D0105_AC_04_段の決まりに外への操作と回数がある():
    """D0105-AC-04"""
    rules = (PLUGIN / "skills/pipe-build/references/stage-rules.md").read_text(encoding="utf-8")
    assert all(w in rules for w in ["R-378", "送信", "1〜2"])
    assert "2回まで" in (PLUGIN / "agents/pipe-builder.md").read_text(encoding="utf-8")


def test_D0105_AC_05_pipe_buildの前提にフックの確かめがある():
    """D0105-AC-05"""
    sec = _section("skills/pipe-build/SKILL.md", "## 0. 前提を確かめる")
    assert "フック" in sec and "/plugin" in sec


def test_D0105_AC_06_版が0_7_0でガイドに節がある():
    """D0105-AC-06"""
    version = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))["version"]
    assert version == "0.7.0"
    guide = (ROOT / "docs" / "guide" / "plugin.md").read_text(encoding="utf-8")
    assert "## 0.6.2 から更新するとき" in guide and "0.7.0" in guide


def test_D0105_AC_07_前書きのdescriptionが変わらない():
    """D0105-AC-07: 直したスキル・エージェントの前書きの description の字数が、直す前（git の HEAD）と同じ。"""
    import subprocess

    for rel in ["skills/pipe-build/SKILL.md", "skills/pipe-live/SKILL.md", "skills/pipe-run/SKILL.md", "agents/pipe-builder.md"]:
        now = (PLUGIN / rel).read_text(encoding="utf-8")
        head = subprocess.run(["git", "show", f"origin/main:plugin/{rel}"], cwd=ROOT, capture_output=True, text=True)
        if head.returncode != 0:
            pytest.skip("origin/main を読めない")

        def desc(t: str) -> str:
            return next(x for x in t.splitlines() if x.startswith("description:"))

        assert desc(now) == desc(head.stdout), rel
