#!/usr/bin/env python3
"""Apply the MyChat companion compaction config to Aurabot's cordis.patch.yml.

Usage:
    python apply_companion_compaction.py <cordis.patch.yml> <prompt.txt>

Rewrites every `retainRatio: 0.05` Aurabot compaction entry to:
    retainRatio: 0.15
    overflowRetainTokens: 8000
    summarizationInstruction: |
      <prompt lines>
"""

from __future__ import annotations

import re
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) != 3:
        print(
            "usage: apply_companion_compaction.py <cordis.patch.yml> <prompt.txt>",
            file=sys.stderr,
        )
        return 2

    yaml_path = Path(sys.argv[1])
    prompt_path = Path(sys.argv[2])
    prompt_lines = prompt_path.read_text(encoding="utf-8").strip().splitlines()
    text = yaml_path.read_text(encoding="utf-8")

    def replace(match: re.Match[str]) -> str:
        indent = match.group(1)
        lines = [
            f"{indent}retainRatio: 0.15",
            f"{indent}overflowRetainTokens: 8000",
            f"{indent}summarizationInstruction: |",
        ]
        lines.extend(f"{indent}  {line}" if line else "" for line in prompt_lines)
        return "\n".join(lines)

    updated, count = re.subn(
        r"^(\s*)retainRatio:\s*0\.05\s*$",
        replace,
        text,
        flags=re.MULTILINE,
    )

    if count == 0:
        if re.search(r"^\s*summarizationInstruction:", text, flags=re.MULTILINE):
            print("already patched")
            return 0
        print("no retainRatio: 0.05 found", file=sys.stderr)
        return 1

    yaml_path.write_text(updated, encoding="utf-8", newline="\n")
    print(f"patched {count} compaction entries")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
