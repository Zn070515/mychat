#!/usr/bin/env python3
"""Inject the client identity and pinned server certificate into a CI IPA.

Compress-Archive (and naive re-zipping) drops Unix modes, which can leave the
app binary non-executable. This repacks explicitly: the main binary keeps
0100755 and every other entry keeps or gets a sane Unix mode.
"""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path

APP = "Payload/MyChat.app"
BINARY = f"{APP}/MyChat"


def mode_for(item: zipfile.ZipInfo) -> int:
    mode = item.external_attr >> 16
    if mode and item.create_system == 3:
        return mode
    if item.is_dir():
        return 0o40755
    if item.filename == BINARY:
        return 0o100755
    return 0o100644


def main() -> int:
    if len(sys.argv) != 5:
        print(
            "usage: inject_client_identity.py <in.ipa> <client.p12> <gateway.cer> <out.ipa>",
            file=sys.stderr,
        )
        return 2

    src, p12, cert, out = (Path(arg) for arg in sys.argv[1:5])
    extras = {
        f"{APP}/client.p12": p12.read_bytes(),
        f"{APP}/gateway.cer": cert.read_bytes(),
    }

    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        seen: set[str] = set()
        for item in zin.infolist():
            if item.filename in extras:
                continue
            zi = zipfile.ZipInfo(item.filename, item.date_time)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 3
            zi.external_attr = mode_for(item) << 16
            zout.writestr(zi, zin.read(item.filename))
            seen.add(item.filename)

        for name, data in extras.items():
            if name in seen:
                continue
            zi = zipfile.ZipInfo(name)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 3
            zi.external_attr = 0o100644 << 16
            zout.writestr(zi, data)

    with zipfile.ZipFile(out) as check:
        names = {item.filename for item in check.infolist()}
        missing = set(extras) - names
        if missing:
            print(f"missing injected files: {sorted(missing)}", file=sys.stderr)
            return 1
        binary = check.getinfo(BINARY)
        if (binary.external_attr >> 16) & 0o111 == 0:
            print("app binary lost its execute bit", file=sys.stderr)
            return 1

    print(f"wrote {out} ({out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
