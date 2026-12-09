"""D0103: 誤ると害の大きい 2 つの道具（審査の計算・pipe-builder の守り）を、決めた範囲の入力の全部で、
道具の中身とは別に書いた仕様と突き合わせる。

例を数件ためすテストは、思いついた形しか見ない。ここでは入力を機械で組み立て、答えは道具の中身を読まずに、
別の計算の仕方（整数だけの計算・文字列の分け方）で出す。食い違いが 1 件でもあれば、その入力（反例）を出して落ちる。

範囲（これより外は言えない）:
  審査の計算  点 {null, 0, 0.25, 0.5, 0.75, 1}・項目 1〜4 個・must 2 つ（違反なし・違反・確かめられない）の全部の組。
              しきい値 {0.5, 0.7, 0.75, 0.8, 1.0}（本体側のみ。プラグイン側は 0.7 固定）。複数回は 2 回と 3 回の組。
  守り        pipe-builder の Bash は、頭・道具名・サブコマンド・引数・記号の組。書き込みは、置き場所の名前・パイプの名前・
              ファイルの名前・パスの崩し（./・//・..・末尾の /）の組。道具 × agent_type の組。
  範囲の外    リンクの先が変わる書き込み（test_guard_hook_symlink.py）・環境変数の置き場所の細かい形・Bash の中の書き込み。
D0103-AC-01〜09。
"""

from __future__ import annotations

import itertools
import json
import os
import re
import shutil
import subprocess
import sys
from collections.abc import Iterator
from fractions import Fraction
from pathlib import Path

import pytest
from chat_support import no_sdk  # noqa: F401
from pipe_in.pipe import judge as engine_judge
from pipe_in_generator import guard_hook, judge_score

pytestmark = pytest.mark.usefixtures("no_sdk")

# ---- 審査の計算：仕様は「4 分の 1 点の個数」と整数の割り算だけ（Fraction も float も使わない） ----------------------

QUARTERS = (None, 0, 1, 2, 3, 4)  # 点 = 個数 / 4。None は確かめられない
MUST_STATES = (False, True, None)  # 違反なし・違反・確かめられない


def half_up_hundredths(numerator: int, denominator: int) -> int:
    """numerator / denominator を、小数 2 桁（100 倍した整数）に四捨五入する。"""
    return (2 * numerator + denominator) // (2 * denominator)


def spec_overall(quarters: tuple[int | None, ...]) -> int | None:
    """点の平均（100 倍の整数）。点が 1 つも無ければ None。1 点 = 25 なので、平均 = 25 * 個数の合計 / 点の数。"""
    given = [q for q in quarters if q is not None]
    return half_up_hundredths(25 * sum(given), len(given)) if given else None


def spec_pass(overall: int | None, musts: tuple[bool | None, ...], threshold_hundredths: int) -> bool:
    return overall is not None and all(m is False for m in musts) and overall >= threshold_hundredths


def level(q: int | None) -> float | None:
    return None if q is None else q / 4


def plugin_run(names: list[str], quarters: tuple[int | None, ...], musts: tuple[bool | None, ...]) -> dict:
    return {
        "reasons": {n: "理由" for n in names},
        "scores": {n: level(q) for n, q in zip(names, quarters, strict=True)},
        "must": {f"m{i}": {"violated": m, "evidence": "根拠"} for i, m in enumerate(musts)},
    }


def engine_data(names: list[str], quarters: tuple[int | None, ...], musts: tuple[bool | None, ...]) -> dict:
    return {
        "criteria": {n: {"reason": "理由", "score": level(q)} for n, q in zip(names, quarters, strict=True)},
        "must": {f"m{i}": {"violated": m, "evidence": "根拠"} for i, m in enumerate(musts)},
    }


def single_grid() -> Iterator[tuple[list[str], tuple, tuple]]:
    for n in range(1, 5):
        names = [f"c{i}" for i in range(n)]
        for quarters in itertools.product(QUARTERS, repeat=n):
            for musts in itertools.product(MUST_STATES, repeat=2):
                yield names, quarters, musts


def test_d0103_ac01_judge_score_matches_integer_spec_on_every_single_run():
    """D0103-AC-01: プラグイン側の計算（judge-score）が、全部の 1 回の採点（点 6 通り × 項目 1〜4 個 × must 9 通り）で、
    整数だけの仕様と同じ総合点・合否・違反の数え方になる。"""
    tried = 0
    for names, quarters, musts in single_grid():
        out = judge_score.score({"runs": [plugin_run(names, quarters, musts)]})
        overall = spec_overall(quarters)
        want_overall = None if overall is None else overall / 100
        want = "pass" if spec_pass(overall, musts, 70) else "fail"
        label = f"点={quarters} must={musts}"
        assert out["overall"] == want_overall, label
        assert out["verdict"] == want, label
        assert [v["name"] for v in out["must_violations"]] == [f"m{i}" for i, m in enumerate(musts) if m is True], label
        assert out["must_unchecked"] == [f"m{i}" for i, m in enumerate(musts) if m is None], label
        tried += 1
    assert tried == sum(6**n for n in range(1, 5)) * 9


def test_d0103_ac02_engine_judge_matches_integer_spec_for_every_threshold():
    """D0103-AC-02: 本体側の計算（段の検証の審査）が、同じ全部の採点 × しきい値 5 通りで、整数だけの仕様と同じ合否・総合点になる。"""
    for names, quarters, musts in single_grid():
        data = engine_data(names, quarters, musts)
        overall = spec_overall(quarters)
        for th in (0.5, 0.7, 0.75, 0.8, 1.0):
            out = engine_judge.evaluate(data, names, [f"m{i}" for i in range(2)], th)
            label = f"点={quarters} must={musts} しきい値={th}"
            assert out.valid, label
            assert out.overall == (None if overall is None else overall / 100), label
            assert out.status == ("pass" if spec_pass(overall, musts, round(th * 100)) else "fail"), label


def test_d0103_ac03_both_implementations_read_the_same_reply_the_same_way():
    """D0103-AC-03: 同じ返りを 2 つの実装（プラグイン側と本体側）に渡すと、点の順序・欠け・丸めによらず同じ総合点と合否になる
    （二重に持っているので、片方だけ直したときのずれを見つける）。"""
    for names, quarters, musts in single_grid():
        a = judge_score.score({"runs": [plugin_run(names, quarters, musts)]})
        b = engine_judge.evaluate(engine_data(names, quarters, musts), names, ["m0", "m1"], 0.7)
        assert (a["overall"], a["verdict"]) == (b.overall, b.status), (names, quarters, musts)


def multi_run_types() -> list[tuple[tuple[int | None, ...], bool | None]]:
    return [(q, m) for q in itertools.product(QUARTERS, repeat=2) for m in MUST_STATES]


def spec_multi(runs: list[tuple[tuple[int | None, ...], tuple[bool | None, ...]]]) -> dict:
    """複数回の仕様。回ごとの総合点（100 倍）→ その平均。項目ごとの平均は点の個数の平均を 4 分の 1 点で。"""
    overalls = [spec_overall(q) for q, _ in runs]
    usable = [o for o in overalls if o is not None]
    overall = half_up_hundredths(sum(usable), len(usable)) if usable else None
    verdicts = ["pass" if spec_pass(o, m, 70) else "fail" for o, (_, m) in zip(overalls, runs, strict=True)]
    bad = any(m is not False for _, ms in runs for m in ms)
    items = []
    for i in range(2):
        given = [q[i] for q, _ in runs if q[i] is not None]
        items.append(half_up_hundredths(25 * sum(given), len(given)) if given else None)
    majority = max(verdicts.count("pass"), verdicts.count("fail"))
    return {
        "overall": overall,
        "verdict": "pass" if overall is not None and not bad and overall >= 70 else "fail",
        "items": items,
        "disagreement": half_up_hundredths(100 * (len(verdicts) - majority), len(verdicts)),
        "range": (max(usable) - min(usable)) if len(usable) >= 2 else None,
        "run_verdicts": verdicts,
    }


@pytest.mark.parametrize("count", [2, 3])
def test_d0103_ac04_judge_score_matches_spec_on_repeated_runs(count):
    """D0103-AC-04: 2 回・3 回の採点（項目 2 つ・must 1 つの全部の組。3 回は 1 項目に絞って全部）で、総合点（回ごとの丸めたあとの平均）・
    項目ごとの平均・合否・回ごとの合否・ばらつき（合否の不一致・総合点の幅）が、整数だけの仕様と同じになる。"""
    if count == 2:
        types = [(q, (m,)) for q, m in multi_run_types()]
    else:
        types = [((q,), (m,)) for q in QUARTERS for m in MUST_STATES]
    names = ["c0", "c1"] if count == 2 else ["c0"]
    for runs in itertools.product(types, repeat=count):
        payload = {"runs": [plugin_run(names, q, m) for q, m in runs]}
        out = judge_score.score(payload)
        want = spec_multi(list(runs)) if count == 2 else spec_multi([((q[0], None), m) for q, m in runs])
        label = f"{runs}"
        assert out["overall"] == (None if want["overall"] is None else want["overall"] / 100), label
        assert out["verdict"] == want["verdict"], label
        assert [r["verdict"] for r in out["runs"]] == want["run_verdicts"], label
        assert out["variance"]["verdict_disagreement"] == want["disagreement"] / 100, label
        rng = want["range"]
        assert out["variance"]["overall_range"] == (None if rng is None else rng / 100), label
        if count == 2:
            assert [out["scores"][n] for n in names] == [None if x is None else x / 100 for x in want["items"]], label


# ---- pipe-builder の守り：Bash --------------------------------------------------------------------------------------

BASH_HEADS = ("", " ", "\t", "\n")
BASH_TOOLS = ("pipe-in-gen", "devpipe-gen", "pipe-in-genx", "xpipe-in-gen", "./pipe-in-gen", "PIPE-IN-GEN", "pipe-in-gen.exe", "python -m pipe_in")
BASH_SUBS = ("list", "new", "check", "design", "chat", "List", "check2", "")
BASH_ARGS = (
    "", " a", " a b", " --force", " --force=1", " --forcex", " x --force", " -f", "  a", "\ta",
    " --pipes-dir /tmp/x", " a;b", " a|b", " a&b", " a`b`", " a$b", " a<b", " a>b", " a(b)", " a{b}", " a\nb", " a\rb",
)
BASH_TAILS = ("", " ", "\n", ";")
SHELL_CHARS = set(";&|`$<>(){}\n\r")


def spec_bash(command: str) -> bool:
    """許すのは `pipe-in-gen list|new|check [引数…]` だけ。つなぐ・書き出す記号と --force は許さない。
    正規表現を使わず、記号の有無と空白で分けた語の並びだけで決める。"""
    if any(c in SHELL_CHARS for c in command):
        return False
    words = command.split()
    if len(words) < 2 or words[0] != "pipe-in-gen" or words[1] not in ("list", "new", "check"):
        return False
    return not any(w == "--force" or w.startswith("--force=") for w in words)


def builder_payload(tool: str, tool_input: dict, cwd: str = "/w/proj", agent: object = "pipe-builder") -> dict:
    return {"agent_type": agent, "tool_name": tool, "tool_input": tool_input, "cwd": cwd}


def test_d0103_ac05_builder_bash_is_denied_unless_the_spec_allows_it():
    """D0103-AC-05: pipe-builder の Bash を、頭・道具名・サブコマンド・引数・記号・末尾の組の全部（8×4×... 通り）で流し、
    「pipe-in-gen の list / new / check だけ・つなぐ記号と --force なし」の仕様と同じ答えになる。"""
    tried = allowed = 0
    for head, tool, sub, arg, tail in itertools.product(BASH_HEADS, BASH_TOOLS, BASH_SUBS, BASH_ARGS, BASH_TAILS):
        command = f"{head}{tool} {sub}{arg}{tail}"
        got = guard_hook.decide(builder_payload("Bash", {"command": command}), pipes_env=None)
        want = spec_bash(command)
        assert (got is None) == want, f"{command!r}: フック={'通す' if got is None else '止める'}・仕様={'通す' if want else '止める'}"
        tried += 1
        allowed += want
    assert tried == len(BASH_HEADS) * len(BASH_TOOLS) * len(BASH_SUBS) * len(BASH_ARGS) * len(BASH_TAILS)
    assert 0 < allowed < tried  # 通す形も止める形も、実際に試している（何をしても通る・止まるテストにしない）


# ---- pipe-builder の守り：書き込み先 --------------------------------------------------------------------------------

PIPES_DIRS = ("pipes", "Pipes", "pipe", "xpipes", "pipes2", "other")
PIPE_NAMES = ("pipe-in-foo", "devpipe-foo", "pipe-in-", "pipe-in-Foo", "pipe-in-fo_o", "pipe-in-foo.bak", "pipe-foo", "pipe-in--a", "pipe-in-é")
FILE_TAILS = (
    "pipe.toml", "README.md", "readme.md", "Pipe.toml", "other.md", "pipe.toml/", "pipe.toml.bak",
    "prompts/a.md", "prompts/a.txt", "prompts/.md", "prompts/_a.md", "prompts/-a.md", "prompts/a-b.c.md", "prompts/a/b.md", "prompts/A.MD",
    "prompts", "prompts/", "prompt/a.md", "x/pipe.toml",
)
PATH_EDITS = ("{}", "./{}", "//{}", "{}/", "x/../{}", "{}/../pipe.toml")
WRITE_ROOTS = ("ROOT", "REL")  # ROOT = 一時フォルダの絶対パス、REL = cwd からの相対


def spec_write(path: str) -> bool:
    """許すのは、…/pipes/(pipe-in|devpipe)-<名前>/ の下の pipe.toml・README.md・prompts/<名前>.md だけ（.. を含むパスは止める）。
    正規表現を使わず、/ で分けた部品の並びを見る。"""
    parts = path.split("/")
    if ".." in re.split(r"[\\/]", path):
        return False
    parts = [p for p in parts if p not in ("", ".")]
    for i, part in enumerate(parts):
        if part != "pipes" or i + 1 >= len(parts):
            continue
        folder = parts[i + 1]
        for head in ("pipe-in-", "devpipe-"):
            name = folder[len(head):] if folder.startswith(head) else None
            if name and name[0] in "abcdefghijklmnopqrstuvwxyz0123456789" and all(c in "abcdefghijklmnopqrstuvwxyz0123456789-" for c in name):
                rest = parts[i + 2 :]
                if rest in (["pipe.toml"], ["README.md"]):
                    return True
                if len(rest) == 2 and rest[0] == "prompts" and rest[1].endswith(".md") and len(rest[1]) > 3:
                    stem = rest[1][:-3]
                    if (stem[0].isascii() and (stem[0].isalnum() or stem[0] == "_")) and all(c.isascii() and (c.isalnum() or c in "_.-") for c in stem):
                        return True
    return False


def write_paths(root: str) -> Iterator[str]:
    for base, pdir, name, tail, edit in itertools.product(WRITE_ROOTS, PIPES_DIRS, PIPE_NAMES, FILE_TAILS, PATH_EDITS):
        core = edit.format(f"{pdir}/{name}/{tail}")
        yield (root + "/" + core) if base == "ROOT" else core


def test_d0103_ac06_builder_writes_are_denied_unless_the_spec_allows_them(tmp_path, monkeypatch):
    """D0103-AC-06: pipe-builder の Write・Edit・MultiEdit の書き込み先を、置き場所の名前・パイプの名前・ファイルの名前・
    パスの崩し（./・//・末尾の /・.. ）× 絶対・相対の全部で流し、仕様と同じ答えになる。通す形も止める形も実際に出ている。"""
    monkeypatch.delenv("PIPE_IN_PIPES_DIR", raising=False)
    monkeypatch.delenv("DEVPIPE_PIPES_DIR", raising=False)
    root = os.fspath(tmp_path)
    tried = allowed = 0
    for path in write_paths(root):
        want = spec_write(path if path.startswith("/") else os.path.join(root, path))
        for tool in ("Write", "Edit", "MultiEdit"):
            got = guard_hook.decide(builder_payload(tool, {"file_path": path}, cwd=root), pipes_env=None)
            assert (got is None) == want, f"{tool} {path!r}: フック={'通す' if got is None else '止める'}・仕様={'通す' if want else '止める'}"
        tried += 1
        allowed += want
    assert tried == len(WRITE_ROOTS) * len(PIPES_DIRS) * len(PIPE_NAMES) * len(FILE_TAILS) * len(PATH_EDITS)
    assert 0 < allowed < tried


AGENT_TYPES = (
    "pipe-builder", "pipe-in:pipe-builder", "other:pipe-builder", "pipe-builder-x", "xpipe-builder", "Pipe-Builder",
    "pipe-judge", "pipe-in:pipe-judge", "pipe-judges", "pipe-stage-x", "general-purpose", "", None, 5, ["pipe-builder"], {"a": 1}, True,
)
TOOLS = (
    "Read", "Glob", "Grep", "Write", "Edit", "MultiEdit", "NotebookEdit", "Bash", "PowerShell", "WebFetch", "WebSearch",
    "Agent", "Task", "Skill", "SubagentHandback", "SubagentHandback ", "subagenthandback", "mcp__x__y", "read", "", None, 5, ["Read"],
)
READ = ("Read", "Glob", "Grep")
GOOD_WRITE = "pipes/pipe-in-foo/pipe.toml"


def spec_agent_tool(agent: object, tool: object) -> str:
    """止めるか通すか（書き込みは正しい書き込み先・Bash は pipe-in-gen list を渡したときの答え）。"""
    if agent is not None and not isinstance(agent, str):
        return "pass" if tool in READ and isinstance(tool, str) else "deny"
    if tool == "SubagentHandback" and isinstance(agent, str):
        return "pass"
    name = agent if isinstance(agent, str) else ""
    last = name.rsplit(":", 1)[-1] if ":" in name else name
    if last == "pipe-judge":
        return "pass" if isinstance(tool, str) and tool in READ else "deny"
    if last == "pipe-builder":
        return "pass" if isinstance(tool, str) and tool in (*READ, "Write", "Edit", "MultiEdit", "Bash") else "deny"
    return "pass"


def test_d0103_ac07_every_agent_type_and_tool_pair_is_decided_by_the_spec(tmp_path):
    """D0103-AC-07: agent_type（名前・<プラグイン>:<名前>・1 字違い・型が違う値）× 道具（読む・書く・Bash・Web・MCP・報告・型が違う値）の全部で、
    pipe-judge は読む道具だけ、pipe-builder は読む・書く（正しい書き込み先）・Bash（pipe-in-gen list）だけ、型のおかしい agent_type は読む道具だけ、
    報告の道具は名前のある相手に通す、それ以外の相手は何も止めない、という仕様と同じ答えになる。"""
    root = os.fspath(tmp_path)
    inputs = {"file_path": f"{root}/{GOOD_WRITE}", "command": "pipe-in-gen list"}
    for agent, tool in itertools.product(AGENT_TYPES, TOOLS):
        payload = {"agent_type": agent, "tool_name": tool, "tool_input": dict(inputs), "cwd": root}
        got = guard_hook.decide(payload, pipes_env=None)
        want = spec_agent_tool(agent, tool)
        assert ("pass" if got is None else "deny") == want, f"agent_type={agent!r} tool={tool!r}: フック={got}・仕様={want}"


def test_d0103_ac01_integer_spec_agrees_with_exact_fractions():
    """D0103-AC-01: 丸めの境目（平均がちょうど 0.625・0.695・0.7 になる組）は、Fraction で計算し直しても、整数の仕様と同じ側に落ちる。"""
    for quarters in itertools.product(range(5), repeat=4):
        exact = Fraction(sum(quarters), 4 * len(quarters))
        rounded = Fraction(half_up_hundredths(25 * sum(quarters), len(quarters)), 100)
        assert abs(rounded - exact) <= Fraction(1, 200)
        assert (rounded >= Fraction(7, 10)) == (spec_overall(quarters) >= 70)


# ---- 検査の道具（tools/）とフックの名指し ----------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"
WRITABLE = {"Write", "Edit", "MultiEdit", "NotebookEdit", "Bash"}
# 残してある推奨の外れ：QA04（フックが pipe-in-gen の中にあり、plugin/ の中の字には名前が出ない。D0103）・
# QE12（tags の語は D0045・D0096 が決めている）・QE14（悪い形を「書かない」ことを見る採点で、何も書かない回でも通るのが本来。
# 頼まれたことをした印は、同じケースの別の採点が見る）
ACCEPTED_SHOULD = {"QE12", "QE14"}  # QA04 は D0104 で guard-spec.json を足して 0 になった


def frontmatter_tools(path: Path) -> set[str]:
    m = re.search(r"^tools:\s*(.+)$", path.read_text(encoding="utf-8"), re.M)
    return {t.strip() for t in m.group(1).split(",")} if m else set()


def test_d0103_ac08_every_writing_agent_is_a_role_the_hook_watches():
    """D0103-AC-08: 書ける道具（Write・Edit・MultiEdit・NotebookEdit・Bash）を持つエージェントは、全部フックが名前で見ている役
    （pipe-builder・pipe-stage・pipe-probe）で、hooks.json は PreToolUse の全部の道具（matcher "*"）で pipe-in-gen guard-hook を呼ぶ。
    新しい書けるエージェントを足してフックに足し忘れると落ちる（harness_lint の QA04 が plugin/ の中の字だけを見て拾えない所の代わり）。"""
    watched = {guard_hook.AGENT, guard_hook.STAGE, guard_hook.PROBE}
    writers = {p.stem: frontmatter_tools(p) & WRITABLE for p in sorted((PLUGIN / "agents").glob("*.md"))}
    writers = {k: v for k, v in writers.items() if v}
    assert writers, "書けるエージェントが 1 つも見つからない（読み方が壊れている）"
    assert set(writers) <= watched, f"フックが見ていない書けるエージェント：{sorted(set(writers) - watched)}"
    hooks = json.loads((PLUGIN / "hooks" / "hooks.json").read_text(encoding="utf-8"))["hooks"]["PreToolUse"]
    assert [(e["matcher"], e["hooks"][0]["command"], e["hooks"][0]["args"]) for e in hooks] == [("*", "pipe-in-gen", ["guard-hook"])]
    # 読むだけの役（pipe-judge）は、書ける道具を持たない
    assert frontmatter_tools(PLUGIN / "agents" / "pipe-judge.md") <= {"Read", "Grep", "Glob"}


def test_d0103_ac09_harness_lint_has_no_required_failures():
    """D0103-AC-09: tools/harness_lint.py（nok の検査の道具の写し）が plugin/ に必須の外れ 0 を言い、推奨の外れは残してある
    3 つの決まり（ACCEPTED_SHOULD）の中だけ。QE16（何もしない回でも通る）・QE17（何を返しても同じ判定）は、scaffold まで流して 0。"""
    lint = ROOT / "tools" / "harness_lint.py"
    cmd = [sys.executable, "-I", str(lint), "--json", "plugin"]
    if shutil.which("pipe-in-gen") and shutil.which("bash"):
        cmd.insert(-1, "--probe-scaffold")
    done = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stdout[-1500:] + done.stderr[-500:]
    report = json.loads(done.stdout)[0]
    assert report["counts"]["must"] == 0
    failed = {r["rule"] for r in report["results"] if r["status"] != "ok"}
    assert failed <= ACCEPTED_SHOULD, f"新しい外れ：{sorted(failed - ACCEPTED_SHOULD)}"
    assert not failed & {"QE16", "QE17", "QC01"}


# ---- D0104：外の命令にあるフックを、証明の道具（kanna_prove.py guard）に見せる -------------------------------------------

# 仕様に書けない決まり：pipe-stage は、段が開いていないとき（この確かめの入力には記録が無い）、読む道具も止める。
# 道具は「書く場所が空の役は、読む道具は通る」としか書けないので、この 2 件だけは食い違いに出る。止める側に厳しいだけで穴ではない
KNOWN_STRICTER = {("pipe-stage", "Read"), ("pipe-in:pipe-stage", "Read")}


def test_d0104_ac01_tool_copies_match_the_lock():
    """D0104-AC-01: tools/ の道具の写しが、控え（kanna-tools.lock.json）と同じ（手で直した写しは落ちる）。"""
    done = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "kanna_sync.py"), "check"], cwd=ROOT, capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stdout[-800:] + done.stderr[-400:]


def test_d0104_ac02_guard_spec_agrees_with_the_hook_on_every_generated_input():
    """D0104-AC-02: plugin/hooks/guard-spec.json（役ごとの書いてよい場所）と、本物の `pipe-in-gen guard-hook` が、
    道具が組み立てた全部の入力（2556 通り・数分）で食い違わない。食い違いは KNOWN_STRICTER の 2 件（段が閉じているときの Read）だけ。"""
    if not shutil.which("pipe-in-gen"):
        pytest.skip("pipe-in-gen が PATH に無い（pip install -e . で入れる）")
    done = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "kanna_prove.py"), "guard", "--json", "plugin"], cwd=ROOT, capture_output=True, text=True, timeout=900)
    assert done.stdout, done.stderr[-800:]
    res = json.loads(done.stdout)
    assert res["problems"] == [], res["problems"]
    assert res["tried"] == res["ran"] > 2000
    assert res["counts"]["deny"] > 0 and res["counts"]["pass"] > 0
    got = {(c["agent"], c["tool"]) for c in res["counterexamples"]}
    assert got <= KNOWN_STRICTER, f"新しい食い違い（反例）：{[c for c in res['counterexamples'] if (c['agent'], c['tool']) not in KNOWN_STRICTER][:5]}"
    assert all(c["expect"] == "pass" and c["got"] == "deny" for c in res["counterexamples"]), "通すはずが止まる向きの食い違いだけを許す"


def test_d0104_ac03_spec_roles_are_the_agents_that_write():
    """D0104-AC-03: 仕様の役は、agents/ の役の全部（pipe-builder・pipe-judge・pipe-probe・pipe-stage）。足し忘れると落ちる。"""
    spec = json.loads((PLUGIN / "hooks" / "guard-spec.json").read_text(encoding="utf-8"))
    assert set(spec["agents"]) == {p.stem for p in (PLUGIN / "agents").glob("*.md")}
    assert spec["command"] == ["pipe-in-gen", "guard-hook"]
