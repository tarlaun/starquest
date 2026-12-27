#!/usr/bin/env python3
"""Parse round JSON from a GitHub Issue body and append it to challenges.json."""

import json
import os
import pathlib
import re
import sys


ALLOWED_KEYS = (
    "id",
    "name",
    "country",
    "center",
    "zoom",
    "minZoom",
    "pitch",
    "bearing",
    "clue",
    "hints",
    "fact",
    "author",
    "starletCode",
)


def extract_json_block(body: str):
    m = re.search(r"```json\s*([\s\S]*?)\s*```", body)
    if not m:
        raise ValueError("No ```json ... ``` code block found in issue body.")
    parsed = json.loads(m.group(1))
    return parsed if isinstance(parsed, list) else [parsed]


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:36] or "community-spot"


def main() -> int:
    body = os.environ.get("ISSUE_BODY", "")
    if not body and len(sys.argv) > 1:
        body = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
    if not body:
        print("ERROR: ISSUE_BODY is empty.", file=sys.stderr)
        return 1

    incoming = extract_json_block(body)
    if not incoming:
        print("ERROR: JSON list is empty.", file=sys.stderr)
        return 1

    challenges_path = pathlib.Path(__file__).resolve().parent.parent / "challenges.json"
    data = json.loads(challenges_path.read_text(encoding="utf-8"))

    global_pack = next((p for p in data["packs"] if p["id"] == "global"), None)
    if not global_pack:
        print("ERROR: 'global' pack not found.", file=sys.stderr)
        return 1

    existing_ids = {
        r["id"] for p in data["packs"] for r in p.get("rounds", [])
    }

    added = []
    for raw in incoming:
        if not isinstance(raw, dict):
            raise ValueError("Each round entry must be a JSON object.")

        name = str(raw.get("name", "")).strip()
        country = str(raw.get("country", "")).strip()
        clue = str(raw.get("clue", "")).strip()
        center = raw.get("center")
        if not name or not country or not clue:
            raise ValueError("Each round requires non-empty name, country, and clue.")
        if (
            not isinstance(center, list)
            or len(center) != 2
            or not (-180 <= float(center[0]) <= 180)
            or not (-90 <= float(center[1]) <= 90)
        ):
            raise ValueError(f"Invalid center for {name!r}: {center!r}")

        base_id = slugify(str(raw.get("id") or f"{name}-{country}"))
        rid = base_id
        suffix = 2
        while rid in existing_ids:
            rid = f"{base_id}-{suffix}"
            suffix += 1
        existing_ids.add(rid)

        zoom = float(raw.get("zoom", 13.7))
        min_zoom = float(raw.get("minZoom", max(2.0, zoom - 2.5)))
        if min_zoom > zoom:
            min_zoom = max(2.0, zoom - 1.5)

        clean = {
            "id": rid,
            "name": name,
            "country": country,
            "center": [round(float(center[0]), 4), round(float(center[1]), 4)],
            "zoom": round(zoom, 2),
            "minZoom": round(min_zoom, 2),
            "pitch": int(round(float(raw.get("pitch", 25)))),
            "bearing": int(round(float(raw.get("bearing", 0)))),
            "clue": clue,
            "hints": [str(h).strip() for h in raw.get("hints", []) if str(h).strip()][:2],
            "fact": str(raw.get("fact") or f"Explore the urban geometry and terrain of {name}.").strip(),
        }
        if raw.get("author") and str(raw["author"]).strip():
            clean["author"] = str(raw["author"]).strip()
        clean["starletCode"] = str(
            raw.get("starletCode")
            or f"starlet.render(bbox=[{clean['center'][0] - 0.03:.2f}, {clean['center'][1] - 0.03:.2f}, {clean['center'][0] + 0.03:.2f}, {clean['center'][1] + 0.03:.2f}], z={round(zoom)})"
        )
        # Keep only whitelisted keys
        clean = {k: clean[k] for k in ALLOWED_KEYS if k in clean}

        global_pack["rounds"].append(clean)
        added.append(f"{name} ({rid})")

    challenges_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Added:", ", ".join(added))
    return 0


if __name__ == "__main__":
    sys.exit(main())
