"""Figma で承認した仕様を、決定の記録として docs/decisions/ に写す（D0107）。

python -m pipe_in skill spec-copy <名前> --sum <値> が、親の会話が Figma から読み戻した docs/pipeline/figma_spec.md を確かめ、
前の写しとの違いを出す。`--write` を付けたときだけ docs/decisions/Dnnnn-<名前>.md に書く（番号は 1 行目の題から取る）。
Figma には触らない。読み戻しの写し間違いは、Figma の中で同じ式で計算した値（--sum）と比べて見つける。
読む場所と書く場所は決まっていて、ほかを指す旗は無い（確認なしで通す pipe-in skill の入口に置くため）。標準ライブラリだけ。
写しの最後の 1 行が印。tests/test_rules.py が copy_problem で、手で直した写しを見つける。
公開してはいけない文字の形（LOCAL_INFO）もここに 1 つだけ置き、追跡しているファイルの検査（tests/test_rules.py）と同じものを使う。
"""

from __future__ import annotations

import argparse
import datetime
import difflib
import hashlib
import re
from pathlib import Path

from . import spec_check

COPY_FROM = 107  # この番号からが Figma の写し。前の記録は動かさない（D0107）
SOURCE = Path("docs") / "pipeline" / "figma_spec.md"
DECISIONS = Path("docs") / "decisions"

UNSYNCED = "Figma に未反映"
HOW_TO_FIX = "Figma で直して、写し直す"
COMMAND = "python -m pipe_in skill spec-copy <名前> --sum <値> --write"

_NAME = re.compile(r"[a-z0-9][a-z0-9-]*", re.ASCII)
_TITLE = re.compile(r"# D(\d{4}) \S", re.ASCII)
_MARK = re.compile(r"\n<!-- (?P<head>[^\n]*)。写した日 (?P<day>\d{4}-\d{2}-\d{2}) sha256:(?P<digest>[0-9a-f]{64}) -->\n*\Z", re.ASCII)

LOCAL_INFO = [
    (re.compile(r"[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9_.-]"), "ユーザー名の入った Windows のパス"),
    (re.compile(r"(?<![A-Za-z0-9_.-])/Users/[A-Za-z0-9_.-]"), "ユーザー名の入った macOS のパス"),
    (re.compile(r"(?<![A-Za-z0-9_.-])/home/[A-Za-z0-9_.-]"), "ユーザー名の入った Linux のパス"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]+"), "メールアドレス"),
    (re.compile(r"figma\.com/[a-z]+/[A-Za-z0-9]{10,}|/spec/[A-Za-z0-9]{10,}/image/"), "Figma のファイルの URL"),
]
# 載せてよいメールアドレス（コミットの共著者の決まった書き方・見本のドメイン）
ALLOWED_MAIL = re.compile(r"noreply@anthropic\.com|@example\.(com|org|net)|@users\.noreply\.github\.com")
# 写すときだけ止めるもの：Figma のコメントの印（まだ話の途中）
_COMMENT = re.compile(r"\[/?comment:")


def local_info(text: str) -> list[tuple[str, str]]:
    """公開してはいけない文字：（種類, 見つけた文字）の並び。"""
    return [
        (what, m.group(0))
        for pattern, what in LOCAL_INFO
        for m in pattern.finditer(text)
        if not (what == "メールアドレス" and ALLOWED_MAIL.search(m.group(0)))
    ]


def private_lines(text: str) -> list[tuple[int, str]]:
    """写す前に止める行：（行の番号, 種類）。中身は返さない（出力にも残さないため）。"""
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        kinds = [what for what, _ in local_info(line)]
        if _COMMENT.search(line):
            kinds.append("Figma のコメントの印")
        found += [(number, kind) for kind in dict.fromkeys(kinds)]
    return found


def _body(text: str) -> str:
    return text.replace("\r\n", "\n").rstrip("\n")


def checksum(body: str) -> str:
    """Figma の中の JavaScript と同じ計算（FNV-1a の 32 ビット。文字は UTF-16 の並び）。式は .claude/skills/pipe-in/figma.md。"""
    data = _body(body).encode("utf-16-le")
    value = 0x811C9DC5
    for i in range(0, len(data), 2):
        value = ((value ^ (data[i] | data[i + 1] << 8)) * 0x01000193) & 0xFFFFFFFF
    return f"{value:08x}"


def _digest(body: str) -> str:
    return hashlib.sha256(_body(body).encode("utf-8")).hexdigest()


def with_mark(body: str, day: str, *, unsynced: bool = False) -> str:
    head = f"{UNSYNCED}の仕様。Figma に入れてから、写し直す" if unsynced else f"Figma の仕様の写し。手で直さない（{HOW_TO_FIX}）"
    return f"{_body(body)}\n\n<!-- {head}。写した日 {day} sha256:{_digest(body)} -->\n"


def _split(text: str) -> tuple[str, re.Match[str] | None]:
    text = text.replace("\r\n", "\n")
    mark = _MARK.search(text)
    return (_body(text[: mark.start()]) if mark else _body(text)), mark


def copy_problem(name: str, text: str) -> str | None:
    """決定の記録 name が、写したときのままか。ままなら None、違えば直し方の文。COPY_FROM より前の番号は見ない。"""
    number = re.match(r"D(\d{4})-", name, re.ASCII)
    if number is None or int(number.group(1)) < COPY_FROM:
        return None
    body, mark = _split(text)
    if mark is None:
        why = "写しの印が無い（最後の行を消したか、手で書いた）"
    elif mark["digest"] != _digest(body):
        why = "写したあとに本文が変わっている"
    else:
        return None
    return f"{name}: {why}。この記録の原本は Figma にある。{HOW_TO_FIX}（{COMMAND}。Figma を使えないときは --sum の代わりに --unsynced）"


def _problems(body: str, args: argparse.Namespace) -> list[str]:
    """書く前に止める理由。"""
    if args.sum is not None and args.sum != checksum(body):
        return [f"写し間違い：{SOURCE.as_posix()} の値は {checksum(body)} で、Figma の値 {args.sum} と違う。読み戻し直す"]
    title = _TITLE.match(body)
    if title is None:
        return ["1 行目は「# Dnnnn <題>」にする"]
    if int(title.group(1)) < COPY_FROM:
        return [f"D{title.group(1)} は写さない（Figma の写しは D{COPY_FROM:04d} から。前の記録を直すときは、新しい記録で置き換える）"]
    found = [f"{line} 行目：{what}（公開してはいけない。Figma で直す）" for line, what in private_lines(body)]
    report = spec_check.check_record(body)
    if report.legacy:
        found.append("要求 UR が 1 つも無い")
    found += [f"{p.kind}：{p.target}　{p.detail}" for p in report.problems]
    others = [p.name for p in DECISIONS.glob(f"D{title.group(1)}-*.md") if p.name != f"D{title.group(1)}-{args.name}.md"]
    found += [f"同じ番号の記録がもうある：{name}" for name in sorted(others)]
    return found


def _parse(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="pipe-in skill spec-copy", allow_abbrev=False, description="Figma で承認した仕様を docs/decisions/ に写す")
    parser.add_argument("name", help="記録の名前（英小文字・数字・-）")
    parser.add_argument("--sum", help="Figma の中で計算した値（8 桁）")
    parser.add_argument("--unsynced", action="store_true", help="Figma につながらない無人の実行だけ。「Figma に未反映」と残す")
    parser.add_argument("--write", action="store_true", help="書く（付けなければ、違いを見せるだけ）")
    args = parser.parse_args(argv)
    if not _NAME.fullmatch(args.name):
        raise SystemExit("pipe-in skill: spec-copy の名前は、英小文字・数字・- だけです")
    if (args.sum is None) is not args.unsynced:
        raise SystemExit("pipe-in skill: spec-copy には --sum <Figma の値> か --unsynced のどちらか 1 つを付けてください")
    return args


def run(args: argparse.Namespace) -> int:
    if not SOURCE.is_file():
        print(f"{SOURCE.as_posix()} が無い。Figma の仕様書を読み戻して、ここに置く")
        return 1
    body = _body(SOURCE.read_text(encoding="utf-8"))
    problems = _problems(body, args)
    if problems:
        print("\n".join([*problems, f"問題 {len(problems)} 件。書いていない"]))
        return 1
    path = DECISIONS / f"D{_TITLE.match(body).group(1)}-{args.name}.md"
    before, mark = _split(path.read_text(encoding="utf-8")) if path.is_file() else ("", None)
    unsynced_before = mark is not None and mark["head"].startswith(UNSYNCED)
    if mark is not None and mark["digest"] == _digest(body) == _digest(before) and unsynced_before is args.unsynced:
        print(f"{path.as_posix()}：変わりなし")
        return 0
    if before == body:
        print("本文は同じ。最後の行の印だけが変わる")
    else:
        print("\n".join(difflib.unified_diff(before.splitlines(), body.splitlines(), "前の写し", "Figma", lineterm="", n=1)))
    if not args.write:
        print(f"{path.as_posix()}：まだ書いていない（違いを確かめたら --write を付ける）")
        return 0
    path.write_text(with_mark(body, datetime.date.today().isoformat(), unsynced=args.unsynced), encoding="utf-8", newline="\n")
    print(f"{path.as_posix()}：書いた")
    return 0
