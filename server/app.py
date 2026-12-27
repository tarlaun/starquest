"""Lightweight Flask + SQLite backend for StarQuest.

Keeps round answers, target coordinates, unrevealed hints, and facts off the
public web root while computing distances and scores server-side.
"""

import json
import math
import os
import random
import secrets
import sqlite3
import time
from pathlib import Path
from flask import Flask, jsonify, request

ROOT_DIR = Path(__file__).resolve().parent.parent
CHALLENGES_PATH = Path(os.environ.get("STARQUEST_CHALLENGES", ROOT_DIR / "challenges.json"))
DB_PATH = Path(os.environ.get("STARQUEST_DB", "/tmp/starquest_sessions.db"))

MAX_SCORE_PER_ROUND = 5000
HINT_COSTS = (300, 400)
SESSION_TTL_SECS = 24 * 3600

app = Flask(__name__)


_CACHE = {"mtime": None, "data": None, "pack_map": None, "round_map": None}


def get_challenges():
    mtime = CHALLENGES_PATH.stat().st_mtime_ns
    if _CACHE["mtime"] != mtime:
        data = json.loads(CHALLENGES_PATH.read_text(encoding="utf-8"))
        pack_map = {}
        round_map = {}
        for pack in data.get("packs", []):
            pack_map[pack["id"]] = pack
            round_map[pack["id"]] = {r["id"]: r for r in pack.get("rounds", [])}
        _CACHE["mtime"] = mtime
        _CACHE["data"] = data
        _CACHE["pack_map"] = pack_map
        _CACHE["round_map"] = round_map
    return _CACHE["data"], _CACHE["pack_map"], _CACHE["round_map"]


get_challenges()


def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS round_state (
            session_id TEXT NOT NULL,
            round_idx INTEGER NOT NULL,
            pack_id TEXT NOT NULL,
            round_id TEXT NOT NULL,
            hints_used INTEGER NOT NULL DEFAULT 0,
            submitted INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            PRIMARY KEY (session_id, round_idx)
        )
        """
    )
    return conn


def haversine_km(a, b):
    r = 6371.0
    lat1, lon1 = math.radians(a[1]), math.radians(a[0])
    lat2, lon2 = math.radians(b[1]), math.radians(b[0])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def destination_point(lng_lat, bearing_rad, dist_km):
    r = 6371.0
    d = dist_km / r
    lat1 = math.radians(lng_lat[1])
    lon1 = math.radians(lng_lat[0])
    lat2 = math.asin(math.sin(lat1) * math.cos(d) + math.cos(lat1) * math.sin(d) * math.cos(bearing_rad))
    lon2 = lon1 + math.atan2(
        math.sin(bearing_rad) * math.sin(d) * math.cos(lat1),
        math.cos(d) - math.sin(lat1) * math.sin(lat2),
    )
    return [math.degrees(lon2), math.degrees(lat2)]


def build_search_zone(target_center, radius_km):
    offset_angle = random.uniform(0, math.tau)
    offset_dist = radius_km * random.uniform(0.22, 0.55)
    zone_center = destination_point(target_center, offset_angle, offset_dist)
    coords = [
        destination_point(zone_center, (i / 64.0) * math.tau, radius_km)
        for i in range(65)
    ]
    return {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [coords]}}


def compute_score(distance_km, half_distance_km, hints_used):
    penalty = sum(HINT_COSTS[i] if i < len(HINT_COSTS) else 400 for i in range(hints_used))
    max_pts = max(1000, MAX_SCORE_PER_ROUND - penalty)
    if distance_km <= 0.25:
        return max_pts
    return round(max_pts * math.exp(-distance_km / half_distance_km))


@app.get("/health")
@app.get("/api/health")
def health():
    _, pack_map, _ = get_challenges()
    return jsonify({"ok": True, "packs": len(pack_map)})


@app.get("/api/packs")
def list_packs():
    data, _, _ = get_challenges()
    public_packs = [
        {
            "id": p["id"],
            "name": p["name"],
            "badge": p.get("badge"),
            "description": p.get("description", ""),
            "mode": p.get("mode", "world"),
            "dailyCount": p.get("dailyCount", 5),
            "scoreHalfDistanceKm": p.get("scoreHalfDistanceKm", 1600),
            "searchRadiusKm": p.get("searchRadiusKm", 220),
            "guessMap": p.get("guessMap", {"center": [12, 22], "zoom": 1.35, "minZoom": 1}),
        }
        for p in data.get("packs", [])
    ]
    return jsonify({
        "version": data.get("version"),
        "starletEndpoints": data.get("starletEndpoints", {}),
        "packs": public_packs,
    })


@app.post("/api/session")
def start_session():
    _, pack_map, _ = get_challenges()
    body = request.get_json(silent=True) or {}
    pack_id = body.get("packId", "global")
    pack = pack_map.get(pack_id)
    if not pack:
        return jsonify({"error": "Unknown pack"}), 404

    pool = list(pack.get("rounds", []))
    count = min(int(pack.get("dailyCount", 5)), len(pool))
    chosen = random.sample(pool, count)

    session_id = secrets.token_urlsafe(18)
    now = int(time.time())

    with get_db() as conn:
        conn.execute("DELETE FROM round_state WHERE created_at < ?", (now - SESSION_TTL_SECS,))
        for idx, r in enumerate(chosen):
            conn.execute(
                """
                INSERT INTO round_state (session_id, round_idx, pack_id, round_id, hints_used, submitted, created_at)
                VALUES (?, ?, ?, ?, 0, 0, ?)
                """,
                (session_id, idx, pack_id, r["id"], now),
            )

    sanitized = []
    for r in chosen:
        # Slight camera jitter (80-180m) so initial camera is not the exact target pin
        spawn = destination_point(r["center"], random.uniform(0, math.tau), random.uniform(0.08, 0.18))
        item = {
            "spawnCenter": [round(spawn[0], 5), round(spawn[1], 5)],
            "zoom": r.get("zoom", 13.5),
            "minZoom": r.get("minZoom", 10.8),
            "pitch": r.get("pitch", 0),
            "bearing": r.get("bearing", 0),
            "clue": r["clue"],
            "hintCount": len(r.get("hints", [])),
        }
        if r.get("starletLayers"):
            item["starletLayers"] = r["starletLayers"]
        sanitized.append(item)

    return jsonify({"sessionId": session_id, "packId": pack_id, "rounds": sanitized})


@app.post("/api/hint")
def get_hint():
    body = request.get_json(silent=True) or {}
    session_id = body.get("sessionId")
    round_idx = body.get("roundIndex")
    if not isinstance(session_id, str) or not isinstance(round_idx, int):
        return jsonify({"error": "Invalid request"}), 400

    with get_db() as conn:
        row = conn.execute(
            "SELECT pack_id, round_id, hints_used, submitted FROM round_state WHERE session_id = ? AND round_idx = ?",
            (session_id, round_idx),
        ).fetchone()
        if not row:
            return jsonify({"error": "Session round not found"}), 404
        pack_id, round_id, hints_used, submitted = row
        if submitted:
            return jsonify({"error": "Round already submitted"}), 409

        _, pack_map, round_map = get_challenges()
        r = round_map.get(pack_id, {}).get(round_id)
        pack = pack_map.get(pack_id)
        if not r or not pack:
            return jsonify({"error": "Round not found"}), 404

        hints = r.get("hints", [])
        if hints_used >= len(hints):
            return jsonify({"error": "No more hints"}), 400

        text = hints[hints_used]
        new_hints_used = hints_used + 1
        conn.execute(
            "UPDATE round_state SET hints_used = ? WHERE session_id = ? AND round_idx = ?",
            (new_hints_used, session_id, round_idx),
        )

    payload = {"hintIndex": hints_used, "text": text, "hintsUsed": new_hints_used}
    if new_hints_used == 2:
        payload["searchZone"] = build_search_zone(r["center"], pack.get("searchRadiusKm", 220))
    return jsonify(payload)


@app.post("/api/guess")
def submit_guess():
    body = request.get_json(silent=True) or {}
    session_id = body.get("sessionId")
    round_idx = body.get("roundIndex")
    guess_coords = body.get("guessCoords")

    if (
        not isinstance(session_id, str)
        or not isinstance(round_idx, int)
        or not isinstance(guess_coords, list)
        or len(guess_coords) != 2
    ):
        return jsonify({"error": "Invalid request"}), 400

    try:
        lng = float(guess_coords[0])
        lat = float(guess_coords[1])
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid coordinates"}), 400

    if not (-180 <= lng <= 180 and -90 <= lat <= 90):
        return jsonify({"error": "Coordinates out of range"}), 400

    with get_db() as conn:
        row = conn.execute(
            "SELECT pack_id, round_id, hints_used, submitted FROM round_state WHERE session_id = ? AND round_idx = ?",
            (session_id, round_idx),
        ).fetchone()
        if not row:
            return jsonify({"error": "Session round not found"}), 404
        pack_id, round_id, hints_used, submitted = row
        if submitted:
            return jsonify({"error": "Round already submitted"}), 409

        _, pack_map, round_map = get_challenges()
        r = round_map.get(pack_id, {}).get(round_id)
        pack = pack_map.get(pack_id)
        if not r or not pack:
            return jsonify({"error": "Round not found"}), 404

        conn.execute(
            "UPDATE round_state SET submitted = 1 WHERE session_id = ? AND round_idx = ?",
            (session_id, round_idx),
        )

    dist_km = haversine_km([lng, lat], r["center"])
    pts = compute_score(dist_km, pack.get("scoreHalfDistanceKm", 1600), hints_used)

    return jsonify({
        "name": r["name"],
        "country": r["country"],
        "center": r["center"],
        "distKm": dist_km,
        "pts": pts,
        "hintsUsed": hints_used,
        "fact": r.get("fact", ""),
        "starletCode": r.get("starletCode", ""),
        "author": r.get("author", ""),
    })
