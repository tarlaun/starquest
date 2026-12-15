#!/usr/bin/env python3
"""Validate challenges.json schema, coordinates, and round uniqueness."""

import json
import pathlib
import sys


def main() -> int:
    path = pathlib.Path(__file__).resolve().parent.parent / "challenges.json"
    data = json.loads(path.read_text(encoding="utf-8"))

    packs = data.get("packs")
    if not isinstance(packs, list) or not packs:
        print("ERROR: 'packs' must be a non-empty list.")
        return 1

    seen_pack_ids = set()
    seen_round_ids = set()
    total_rounds = 0

    for pack in packs:
        pid = pack.get("id")
        if not pid or pid in seen_pack_ids:
            print(f"ERROR: invalid or duplicate pack id: {pid!r}")
            return 1
        seen_pack_ids.add(pid)

        rounds = pack.get("rounds", [])
        if len(rounds) < pack.get("dailyCount", 5):
            print(f"ERROR: pack {pid!r} has fewer rounds than dailyCount.")
            return 1

        for r in rounds:
            total_rounds += 1
            rid = r.get("id")
            if not rid or rid in seen_round_ids:
                print(f"ERROR: invalid or duplicate round id: {rid!r}")
                return 1
            seen_round_ids.add(rid)

            center = r.get("center")
            if (
                not isinstance(center, list)
                or len(center) != 2
                or not (-180 <= center[0] <= 180)
                or not (-90 <= center[1] <= 90)
            ):
                print(f"ERROR: invalid center for round {rid!r}: {center!r}")
                return 1

            for field in ("name", "country", "clue", "fact"):
                if not isinstance(r.get(field), str) or not r[field].strip():
                    print(f"ERROR: missing {field!r} in round {rid!r}")
                    return 1

            if r.get("minZoom", 0) > r.get("zoom", 14):
                print(f"ERROR: minZoom > zoom in round {rid!r}")
                return 1

    print(f"OK: validated {len(packs)} packs and {total_rounds} rounds.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
