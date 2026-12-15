# StarQuest — GeoGuessr for Open Spatial Data

> Guess cities, landmarks, wildfire zones, and solar corridors from **pure vector-tile geometry** with zero text labels.

**Live Portal:** https://starmap.cs.ucr.edu/starquest/

StarQuest is an interactive, open-source spatial deduction game built for the **StarMap** ecosystem at UC Riverside's Big Data Lab:

- **[StarMap](https://starmap.cs.ucr.edu/)** — Web platform for interactive exploration of massive geospatial vector-tile repositories.
- **[Starlet](https://github.com/ucr-bdlab/starlet)** — Lightweight Python spatial partitioning & Mapbox Vector Tile (MVT) server powering the live Los Angeles (3.88M building footprints) and Riverside County (160+ datasets) challenge packs.
- **Catalyst** — Catalogue-driven natural-language & schema discovery, inspiring the progressive geographic hints and interactive search zones in every round.

---

## Features

- **3 Playable Packs (40 Rounds Total)**
  - **Daily Planet** — Deterministic daily 5-round global challenge drawn from 30 iconic cities and landforms (same 5 locations for everyone each UTC day) rendered with label-free OpenFreeMap Liberty landcover, Mapzen Terrarium 3D terrain hillshade, and height-colored 3D building extrusions.
  - **Starlet Live: LA** — Streamed live from `starmap.cs.ucr.edu/demo/t/` (`la_buildings`, `la_fire_damage`, `la_fire_history`, `la_metro_lines`, `la_metro_stations`, `la_parks`, `la_bikeways`, `la_quakes`).
  - **Starlet Live: Riverside** — Streamed live from `starmap.cs.ucr.edu/riverside/t/` (`building_footprints`, `airport_runways`, `solar_projects`, `faults`, `water_bodies`, `fire_hazard_zones`, `county_parks`, `centerlines`).
- **Zero-Label Spatial Lens** — Strips all `symbol` and `boundary` layers at runtime so you read pure footprints, landcover, terrain relief, and transit geometry.
- **Two-Stage Catalyst Hints** — Hint 1 reveals a geographic clue (`-300` max pts); Hint 2 highlights an interactive Search Zone circle directly on the guess minimap (`-400` max pts).
- **Shareable Result Cards** — Wordle-style emoji grid and score summary (`X / 25,000`) ready to paste onto LinkedIn or X.
- **RTL Label Support & Zero Build Step** — Uses `@mapbox/mapbox-gl-rtl-text` on the guess/reveal maps and runs purely on HTML, CSS, vanilla ES modules, and MapLibre GL JS.

---

## Run Locally

Because StarQuest uses `fetch('challenges.json')` and ES modules, serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. When running outside `starmap.cs.ucr.edu`, the Starlet Live packs automatically connect to the public CORS-enabled tile endpoints on `https://starmap.cs.ucr.edu`.

---

## Validate Challenge Packs

```bash
python3 scripts/validate_challenges.py
```

---

## Contributing

New cities, landmarks, and Starlet dataset packs are very welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add rounds to `challenges.json` in a few lines of JSON.

## License

MIT — see [LICENSE](LICENSE).
