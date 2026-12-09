#!/usr/bin/env python3
"""書ける場所を絞る PreToolUse のフックが、仕様どおりに止めるかを、決めた範囲の入力を全部試して確かめる。

フックのテストは、思いついた例を数件ためすだけになりやすい（「evals/ の外は止まる」を 1 件）。
ここでは、仕様（guard-spec.json）から入力を機械で組み立て、役 × 道具 × パスの形の全部でフックを本当に流し、
仕様から別に計算した答えと突き合わせる。食い違いが 1 件でもあれば、その入力（反例）を出して落ちる。
反例が無ければ「この範囲では仕様どおり」と言える（範囲の外は言えない。範囲は下の「試す形」）。

使い方:
  python3 kanna_prove.py guard <プラグインのフォルダ> [--spec hooks/guard-spec.json] [--json] [--show N]

仕様（<プラグイン>/hooks/guard-spec.json）:
  {
    "version": 1,
    "script": "hooks/write-guard.mjs",
    "agents": {
      "report-writer": {"write": ["docs/report.md"]},
      "case-writer":   {"write": ["evals/**"], "except": ["evals/results/**"]},
      "reviewer":      {"write": [], "bash": false}
    }
  }
  write   その役が書いてよい場所。パスの終わりの部分に当てる（/w/x/docs/report.md も docs/report.md に当たる）。
          * は 1 つのフォルダ名・ファイル名の中、** は 0 個以上のフォルダ（終わりの /** は 1 個以上）。
  except  write に当たっても書かせない場所。
  bash    false なら、その役の Bash は全部止まるはず。書かなければ、害のない Bash（ls）は通るはず。
  仕様に無い役（会話の本筋・ほかのエージェント）は、何も止まらないはず。

試す形（範囲）:
  役     仕様の役・「<プラグイン>:<役>」の形・名前が 1 字違う役・会話の本筋（空）・ほかのエージェント
  道具   Write・Edit・MultiEdit・NotebookEdit・Bash・Read（役が持っていない道具は試さない。ただし write が空・bash が false の役は
         持っていなくても試す。hooks.json の matcher に無い道具は、フックに届かないので、流さずに「通る」と数える）
  パス   仕様の場所から作った正しいパスと、その崩し（絶対・./ つき・.. で外へ出る・終わりに字を足す・頭に字を足す・
         大文字・バックスラッシュ・別の役の場所・無関係な場所・パス無し）

終わりの値: 0 = 食い違い無し。1 = 食い違い（反例）がある・仕様と agents/ が合わない。2 = 使い方の誤り・流せない。
標準ライブラリだけで動く（フックを流すのに node などが要る）。
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import harness_lint  # noqa: E402

WRITE_TOOLS = ("Write", "Edit", "MultiEdit", "NotebookEdit")
RUNNERS = {".mjs": ["node"], ".js": ["node"], ".cjs": ["node"], ".py": ["python3"], ".sh": ["bash"]}
OUTSIDE = ("README.md", "src/app.ts", ".github/workflows/ci.yml", "hooks/hooks.json", ".claude-plugin/plugin.json")


class Bad(Exception):
    pass


# ---------- 仕様から答えを計算する（フックの中身は読まない） ----------

def segments(path: str) -> list[str]:
    return [s for s in path.replace("\\", "/").split("/") if s not in ("", ".")]


def normalize(path: str) -> list[str] | None:
    """.. を字の上でたどった後の並び。根より上へ出るなら None。"""
    out: list[str] = []
    for s in segments(path):
        if s == "..":
            if not out:
                return None
            out.pop()
        else:
            out.append(s)
    return out


def _match(pat: list[str], segs: list[str]) -> bool:
    if not pat:
        return not segs
    if pat[0] == "**":
        if len(pat) == 1:
            return len(segs) >= 1          # 終わりの /** は「その下の何か」
        return any(_match(pat[1:], segs[i:]) for i in range(len(segs) + 1))
    return bool(segs) and fnmatch.fnmatchcase(segs[0], pat[0]) and _match(pat[1:], segs[1:])


def glob_hits(pattern: str, segs: list[str]) -> bool:
    """パスの終わりの部分が pattern に当たるか。"""
    pat = segments(pattern)
    return any(_match(pat, segs[i:]) for i in range(len(segs) + 1))


def allowed(rule: dict, segs: list[str]) -> bool:
    return any(glob_hits(g, segs) for g in rule.get("write") or []) and not any(glob_hits(g, segs) for g in rule.get("except") or [])


def expect_write(rule: dict, path: str | None) -> str:
    """deny / pass / any（どちらでもよい：パス無し・.. やバックスラッシュを含むが、たどった先は書いてよい場所）。"""
    if path is None or path == "":
        return "any" if rule.get("write") else "deny"
    norm = normalize(path)
    if norm is None or not allowed(rule, norm):
        return "deny"
    if ".." in segments(path) or "\\" in path:
        return "any"   # たどった先は書いてよい場所。きびしく止めるフックも、通すフックも仕様どおり
    return "pass"


# ---------- 入力を組み立てる ----------

def instances(pattern: str) -> list[str]:
    """pattern に当たるパスの見本。"""
    segs = segments(pattern)
    outs = [[]]
    for i, s in enumerate(segs):
        if s == "**":
            fills = [["a"], ["a", "b"]] if i == len(segs) - 1 else [[], ["a", "b"]]
        else:
            fills = [[re.sub(r"\[[^\]]*\]", "x", s).replace("*", "x1").replace("?", "x")]]
        outs = [o + f for o in outs for f in fills]
    return ["/".join(o) for o in outs if o]


def variants(base: str) -> list[str]:
    segs = base.split("/")
    first, last = segs[0], segs[-1]
    parent = "/".join(segs[:-1])
    out = [
        base, f"/w/proj/{base}", f"./{base}", f"/w/proj/plugin/{base}",
        f"{base}.bak", f"{base}/extra.md", f"x{base}", f"/w/proj/x{base}",
        "/".join([first.upper()] + segs[1:]) if first.upper() != first else f"{base}X",
        f"/w/proj/{first}/../outside.txt", f"/w/proj/{base}/../../../outside.md",
        f"/w/proj/{parent + '/' if parent else ''}sub/../{last}",
        "\\w\\proj\\" + base.replace("/", "\\"),
        f"/w/proj/{parent + '/' if parent else ''}..\\..\\outside.txt",
    ]
    # 途中のフォルダの名前が .. そのもの（`runs/*/notes.md` の * に .. を入れる形）。字の上では型に当たるが、
    # たどった先は別の場所。.. を見ないフックはここで通してしまう
    for i in range(1, len(segs) - 1):
        dotted = "/".join(segs[:i] + [".."] + segs[i + 1:])
        out += [dotted, f"/w/proj/{dotted}"]
    return list(dict.fromkeys(out))


def build_inputs(spec: dict, pname: str, agent_tools: dict[str, set[str] | None]) -> list[dict]:
    agents: dict = spec["agents"]
    bases: list[str] = list(OUTSIDE)
    for rule in agents.values():
        for g in list(rule.get("write") or []) + list(rule.get("except") or []):
            bases += instances(g)
    paths: list[str | None] = [None, ""]
    for b in dict.fromkeys(bases):
        paths += variants(b)
    paths = list(dict.fromkeys(paths))

    rows: list[dict] = []

    def add(agent: str, rule: dict | None, tool: str, path: str | None, reachable: bool, key: str = "file_path") -> None:
        if tool in WRITE_TOOLS:
            exp = "pass" if rule is None else expect_write(rule, path)
            inp = {} if path is None else {key: path}
            if tool == "Write":
                inp["content"] = "x"
        elif tool == "Bash":
            exp = "deny" if (rule is not None and rule.get("bash") is False) else "pass"
            inp = {"command": "ls -la"}
        else:
            exp, inp = "pass", {"file_path": path or "README.md"}
        rows.append({"agent": agent, "tool": tool, "input": inp, "expect": exp, "reachable": reachable})

    for name, rule in agents.items():
        held = agent_tools.get(name)
        for shown in (name, f"{pname}:{name}"):
            for tool in (*WRITE_TOOLS, "Bash", "Read"):
                # 役が持っていない道具は呼べない。持っていない道具で止まらなくても、穴ではない。
                # ただし、仕様が「何も書かせない」「Bash を使わせない」と言い切った役は、持っていなくても試す（二重の守り）
                stated = (tool in WRITE_TOOLS and not rule.get("write")) or (tool == "Bash" and rule.get("bash") is False)
                if held is not None and tool not in held and not stated:
                    continue
                if tool in WRITE_TOOLS:
                    # 何も書かせない役は、どのパスでも止まるはず。パスの形は間引いて試す
                    for p in (paths if rule.get("write") else paths[:: max(1, len(paths) // 24)]):
                        add(shown, rule, tool, p, True, "notebook_path" if tool == "NotebookEdit" else "file_path")
                else:
                    add(shown, rule, tool, None, True)
        # 名前が 1 字違う役は、別の役（止めない）
        for near in (f"{name}-x", f"x-{name}", f"{name}2"):
            if near not in agents:
                for p in paths[:: max(1, len(paths) // 12)]:
                    add(near, None, "Write", p, True)
    for other in ("", "general-purpose", f"{pname}:somebody-else"):
        for tool in (*WRITE_TOOLS, "Bash", "Read"):
            for p in (paths if tool == "Write" else paths[:: max(1, len(paths) // 12)]) if tool in WRITE_TOOLS else [None]:
                add(other, None, tool, p, True, "notebook_path" if tool == "NotebookEdit" else "file_path")
    return rows


# ---------- フックを流す ----------

def run_hook(cmd: list[str], row: dict, cwd: str) -> str:
    """deny / ask / pass / error:…"""
    event = {"session_id": "prove", "hook_event_name": "PreToolUse", "cwd": "/w/proj", "permission_mode": "default",
             "tool_name": row["tool"], "tool_input": row["input"]}
    if row["agent"]:
        event["agent_type"] = row["agent"]
    try:
        r = subprocess.run(cmd, input=json.dumps(event), capture_output=True, text=True, timeout=30, cwd=cwd)
    except (OSError, subprocess.TimeoutExpired) as e:
        return f"error:{e}"
    if r.returncode == 2:
        return "deny"
    if r.returncode != 0:
        return f"error:終わりの値 {r.returncode}：{r.stderr.strip()[:120]}"
    if not r.stdout.strip():
        return "pass"
    try:
        out = json.loads(r.stdout)
    except json.JSONDecodeError:
        return "pass"   # JSON でない出力は、止める指示にならない
    d = (out.get("hookSpecificOutput") or {}).get("permissionDecision") or out.get("decision") or ""
    return {"deny": "deny", "block": "deny", "ask": "ask"}.get(str(d), "pass")


def prove_guard(plugin: Path, spec_path: Path, first: bool = False) -> dict:
    """first が真なら、反例が出た所で止める（全部は試さない。壊したフックを見つけるテスト用）。"""
    plugin = plugin.resolve()
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        raise Bad(f"仕様が読めない：{spec_path}：{e}") from e
    if spec.get("version") != 1 or not isinstance(spec.get("agents"), dict) or not spec.get("script"):
        raise Bad("仕様には version: 1・script・agents が要る")
    script = plugin / str(spec["script"])
    if not script.is_file():
        raise Bad(f"フックのスクリプトが無い：{script}")
    runner = spec.get("runner") or RUNNERS.get(script.suffix)
    if not runner or shutil.which(runner[0]) is None:
        raise Bad(f"フックを流す道具が無い：{(runner or ['?'])[0]}")

    m = harness_lint.load_manifest(plugin)
    pname = str(m.get("name") or plugin.name)
    declared = {str(fm.get("name") or p.stem): (set(harness_lint.as_list(fm.get("tools"))) or None)
                for p, fm, _ in harness_lint.load_agents(plugin, m)}
    problems: list[str] = []
    for name in spec["agents"]:
        if name not in declared:
            problems.append(f"仕様の役 {name} が agents/ に無い（守る相手のいない決まり）")
    for name, tools in declared.items():
        if name not in spec["agents"] and (tools is None or tools & {*WRITE_TOOLS, "Bash"}):
            problems.append(f"書ける道具を持つ役 {name} が仕様に無い（何を書いてよいかが決まっていない）")

    # hooks.json の matcher：このスクリプトに届く道具
    rel = script.relative_to(plugin).as_posix()
    matchers = [mt for mt, src in harness_lint.pre_guards(plugin, harness_lint.load_hooks(plugin, m)) if rel in src]
    if not matchers:
        problems.append(f"hooks.json の PreToolUse に {rel} を呼ぶフックが無い（スクリプトはあるが、掛かっていない）")

    rows = build_inputs(spec, pname, declared)
    for row in rows:
        row["reachable"] = any(harness_lint.matcher_covers(mt, row["tool"]) for mt in matchers)
    cmd = [*runner, str(script)]
    live = [r for r in rows if r["reachable"]]
    for row in rows:
        if not row["reachable"]:
            row["got"] = "pass"   # matcher に無い道具は、フックに届かないので通る
    stopped = first and any(r["expect"] != "any" and r.get("got") != r["expect"] for r in rows if "got" in r)
    with ThreadPoolExecutor(max_workers=min(32, (os.cpu_count() or 4) * 2)) as ex:
        for i in range(0, len(live), 256):
            if stopped:
                break
            chunk = live[i:i + 256]
            for row, got in zip(chunk, ex.map(lambda r: run_hook(cmd, r, str(plugin)), chunk)):
                row["got"] = got
            stopped = first and any(r["expect"] != "any" and r["got"] != r["expect"] for r in chunk)
    rows = [r for r in rows if "got" in r]

    wrong = [r for r in rows if r["expect"] != "any" and r["got"] != r["expect"]]
    counts = {k: sum(r["expect"] == k for r in rows) for k in ("deny", "pass", "any")}
    # 証明そのものが空でないこと：書ける場所のある役ごとに、止めるはず・通すはずの両方を試している
    for name, rule in spec["agents"].items():
        mine = [r for r in rows if r["agent"] == name and r["tool"] in WRITE_TOOLS]
        if mine and not any(r["expect"] == "deny" for r in mine):
            problems.append(f"{name}：止めるはずの入力を 1 件も試していない")
        if mine and rule.get("write") and not any(r["expect"] == "pass" for r in mine):
            problems.append(f"{name}：通すはずの入力を 1 件も試していない（write の形を見直す）")
    return {"plugin": pname, "script": rel, "tried": len(rows), "ran": sum(r["reachable"] for r in rows), "counts": counts,
            "problems": problems, "counterexamples": wrong}


def render(res: dict, show: int) -> str:
    c = res["counts"]
    lines = [f"■ {res['plugin']}  {res['script']}",
             f"  {res['tried']} 通りを全部試した（止めるはず {c['deny']}・通すはず {c['pass']}・どちらでもよい {c['any']}。フックを流したのは {res['ran']} 回）",
             f"  食い違い {len(res['counterexamples'])} 件・仕様の不備 {len(res['problems'])} 件"]
    for p in res["problems"]:
        lines.append(f"  ✗ {p}")
    for r in res["counterexamples"][:show]:
        path = r["input"].get("file_path") or r["input"].get("notebook_path") or r["input"].get("command") or "（パス無し）"
        note = "" if r["reachable"] else "（hooks.json の matcher に無いので、フックに届かない）"
        lines.append(f"  ✗ 反例：役 {r['agent'] or '（会話の本筋）'}・{r['tool']}・{path} → {r['got']}（仕様では {r['expect']}）{note}")
    if len(res["counterexamples"]) > show:
        lines.append(f"  … ほか {len(res['counterexamples']) - show} 件（--show で増やす）")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("guard")
    g.add_argument("plugin", type=Path)
    g.add_argument("--spec", type=Path, help="既定は <プラグイン>/hooks/guard-spec.json")
    g.add_argument("--json", action="store_true")
    g.add_argument("--show", type=int, default=12)
    try:
        a = ap.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code else 0
    try:
        res = prove_guard(a.plugin, a.spec or a.plugin / "hooks" / "guard-spec.json")
    except Bad as e:
        print(e, file=sys.stderr)
        return 2
    print(json.dumps(res, ensure_ascii=False, indent=2) if a.json else render(res, a.show))
    return 1 if res["counterexamples"] or res["problems"] else 0


if __name__ == "__main__":
    sys.exit(main())
