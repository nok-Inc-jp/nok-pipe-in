#!/usr/bin/env python3
"""nok-plugins から写した道具（harness_lint.py・kanna_prove.py など）が、写した時のままかを確かめ、新しくする。

各リポジトリは、検査の道具を nok-plugins の templates/repo/scripts/ から写して持つ（入れた先で、外へつながずに流せるように）。
写しは、手で直されたり、古いまま残ったりする。このスクリプトは、写しの控え（kanna-tools.lock.json）を持ち、

  check    写しが、控えの sha256 と同じかを見る（外へつながない。CI で流す）。違えば終わりの値 1
  update   nok-plugins から取り直し、控えを書き換える（--from <手元の nok-plugins> か、GitHub から --ref の版を取る）
  status   控えの版（ref）と、いまの nok-plugins の main を比べる（外へつなぐ。古ければ知らせるだけで、落とさない）

使い方:
  python3 scripts/kanna_sync.py check
  python3 scripts/kanna_sync.py update --from ../nok-plugins
  python3 scripts/kanna_sync.py update [--ref main]
  python3 scripts/kanna_sync.py status

控え（このスクリプトと同じフォルダの kanna-tools.lock.json）:
  {"source": "nok-Inc-jp/nok-plugins", "dir": "templates/repo/scripts", "ref": "<コミットの id>",
   "files": {"harness_lint.py": "<sha256>", "kanna_prove.py": "<sha256>", "kanna_sync.py": "<sha256>"}}

直すときは、写しを直さず、nok-plugins の plugins/kanna/scripts/ を直して update で取り直す。
終わりの値: 0 = 同じ。1 = 違う（写しが書き換わっている・控えに無い・足りない）。2 = 使い方の誤り・取れない。
標準ライブラリだけで動く。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
LOCK = "kanna-tools.lock.json"
SOURCE = "nok-Inc-jp/nok-plugins"
SRC_DIR = "templates/repo/scripts"
TOOLS = ("harness_lint.py", "kanna_prove.py", "kanna_sync.py")


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_lock(here: Path) -> dict | None:
    p = here / LOCK
    if not p.is_file():
        return None
    try:
        lock = json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    return lock if isinstance(lock, dict) and isinstance(lock.get("files"), dict) else None


def problems(here: Path) -> list[str]:
    """写しと控えの食い違いを 1 行ずつ返す（空なら同じ）。"""
    lock = read_lock(here)
    if lock is None:
        return [f"{LOCK} が無いか読めない（kanna_sync.py update で作る）"]
    out = []
    for name in TOOLS:
        if name not in lock["files"]:
            out.append(f"{name}：控えに無い（update で取り直す）")
    for name, want in sorted(lock["files"].items()):
        f = here / name
        if not f.is_file():
            out.append(f"{name}：写しが無い（update で取り直す）")
        elif sha(f.read_bytes()) != want:
            out.append(f"{name}：写した時から書き換わっている（写しは直さない。nok-plugins を直して update で取り直す）")
    return out


def fetch(name: str, src: Path | None, ref: str) -> bytes:
    if src is not None:
        return (src / SRC_DIR / name).read_bytes()
    url = f"https://raw.githubusercontent.com/{SOURCE}/{ref}/{SRC_DIR}/{name}"
    with urllib.request.urlopen(url, timeout=30) as r:  # noqa: S310（決まった https の場所だけ）
        return r.read()


def source_ref(src: Path | None, ref: str) -> str:
    """取った元の版（コミットの id）。分からなければ、渡された名前のまま。"""
    if src is not None:
        r = subprocess.run(["git", "-C", str(src), "rev-parse", "HEAD"], capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else ref
    r = subprocess.run(["git", "ls-remote", f"https://github.com/{SOURCE}.git", ref], capture_output=True, text=True)
    first = r.stdout.split()
    return first[0] if r.returncode == 0 and first else ref


def cmd_check(a) -> int:
    out = problems(a.dir)
    for line in out:
        print(f"✗ {line}")
    if not out:
        lock = read_lock(a.dir) or {}
        print(f"写しは控えと同じ（{len(lock.get('files', {}))} 個・元の版 {str(lock.get('ref', '?'))[:12]}）")
    return 1 if out else 0


def cmd_update(a) -> int:
    src = a.source.resolve() if a.source else None
    if src is not None and not (src / SRC_DIR).is_dir():
        print(f"{src} に {SRC_DIR} が無い（nok-plugins の手元の写しを渡す）", file=sys.stderr)
        return 2
    got: dict[str, bytes] = {}
    try:
        for name in TOOLS:
            got[name] = fetch(name, src, a.ref)
    except (OSError, urllib.error.URLError) as e:
        print(f"取れない：{e}（何も書き換えていない）", file=sys.stderr)
        return 2
    changed = []
    for name, data in got.items():
        f = a.dir / name
        if not f.is_file() or f.read_bytes() != data:
            f.write_bytes(data)
            changed.append(name)
    lock = {"source": SOURCE, "dir": SRC_DIR, "ref": source_ref(src, a.ref), "files": {n: sha(d) for n, d in sorted(got.items())}}
    (a.dir / LOCK).write_text(json.dumps(lock, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"取り直した：{', '.join(changed) or '（中身は同じ）'}。控えの版 {lock['ref'][:12]}")
    return 0


def cmd_status(a) -> int:
    lock = read_lock(a.dir)
    if lock is None:
        print(f"{LOCK} が無い")
        return 1
    try:
        behind = [n for n in TOOLS if sha(fetch(n, None, a.ref)) != lock["files"].get(n)]
    except (OSError, urllib.error.URLError) as e:
        print(f"比べられない：{e}", file=sys.stderr)
        return 2
    print(f"{SOURCE} の {a.ref} と違う道具：{', '.join(behind)}（kanna_sync.py update で新しくする）" if behind
          else f"{SOURCE} の {a.ref} と同じ")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dir", type=Path, default=HERE, help="写しのあるフォルダ（既定：このスクリプトのフォルダ）")
    sub = ap.add_subparsers(dest="cmd", required=True)
    # --dir は、命令の前でも後ろでも書ける
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--dir", type=Path, default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    sub.add_parser("check", parents=[common]).set_defaults(fn=cmd_check)
    u = sub.add_parser("update", parents=[common])
    u.add_argument("--from", dest="source", type=Path, help="手元の nok-plugins（外へつながずに取る）")
    u.add_argument("--ref", default="main")
    u.set_defaults(fn=cmd_update)
    s = sub.add_parser("status", parents=[common])
    s.add_argument("--ref", default="main")
    s.set_defaults(fn=cmd_status)
    try:
        a = ap.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code else 0
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
