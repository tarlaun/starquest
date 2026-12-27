# StarQuest — GeoGuessr for Open Spatial Data

> Guess cities, landmarks, and wildfire zones from **pure vector-tile geometry** with zero text labels.

**Live Portal:** https://starmap.cs.ucr.edu/starquest/  
**Create Custom Packs:** https://starmap.cs.ucr.edu/starquest/create.html

StarQuest is an interactive, open-source spatial deduction game built for the **StarMap** ecosystem at UC Riverside's Big Data Lab:

- **[StarMap](https://starmap.cs.ucr.edu/)** — Web platform for interactive exploration of massive geospatial vector-tile repositories.
- **[Starlet](https://github.com/ucr-bdlab/starlet)** — Lightweight Python spatial partitioning & Mapbox Vector Tile (MVT) server powering the live Los Angeles challenge pack.
- **Catalyst** — Catalogue-driven natural-language & schema discovery, inspiring the progressive geographic hints and interactive search zones in every round.

---

## Features

- **2 Playable Packs (55 Rounds Total)**
  - **Global** — 5-round global challenge drawn from 50 iconic cities and landforms rendered with label-free OpenFreeMap Liberty landcover, Mapzen Terrarium 3D terrain hillshade, and height-colored 3D building extrusions.
  - **Starlet Live: LA** — Streamed live from `starmap.cs.ucr.edu/demo/t/` (`la_buildings`, `la_fire_damage`, `la_fire_history`, `la_metro_lines`, `la_metro_stations`, `la_parks`, `la_bikeways`, `la_quakes`).
- **StarQuest Studio (`+ Create`)** — Frame 1–5 custom rounds on the live blind map, test with **Test View**, generate an instant playable `#pack=...` share link, or submit directly to [GitHub](https://github.com/tarlaun/starquest) with optional `@handle` creator credit.
- **Two-Stage Hints** — Hint 1 reveals a geographic clue (`-300` max pts); Hint 2 highlights an interactive Search Zone circle directly on the guess minimap (`-400` max pts).
- **Server-Side Answers & Scoring (`server/app.py`)** — In production (`starmap.cs.ucr.edu/starquest/`), `challenges.json` is kept off the public web root; sessions, progressive hints, and Haversine scoring run via Flask + SQLite (`api/`), while local static clones gracefully fall back to `challenges.json`.
- **Shareable Result Cards & RTL Support** — Wordle-style emoji grid (`X / 25,000`) for LinkedIn/X and `@mapbox/mapbox-gl-rtl-text` for Arabic/RTL map labels.

---

## Run Locally

### Static Mode (Zero Dependencies)
For quick local UI testing or authoring rounds:

```bash
python3 -m http.server 8080
```

Open http://localhost:8080 (`app.js` automatically falls back to local `challenges.json` when `api/packs` is absent, and connects to CORS-enabled `https://starmap.cs.ucr.edu/demo/t/` for Starlet Live: LA tiles).

### With Server-Side API (Production Mode)
Requires Python + Flask (`pip install flask gunicorn`):

```bash
gunicorn --chdir server --workers 4 --bind 127.0.0.1:8770 app:app
```

---

## Validate Challenge Packs & JS

```bash
python3 scripts/validate_challenges.py
node --check map-style.js && node --check app.js && node --check create.js
```

---

## Contributing

New cities, landmarks, and Starlet dataset packs are welcome—either via **[StarQuest Studio](https://starmap.cs.ucr.edu/starquest/create.html)** or a PR! See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
