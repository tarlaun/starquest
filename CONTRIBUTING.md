# Contributing to StarQuest

Contributions are very welcome—especially new **global locations**, **regional Starlet packs**, **UI/accessibility improvements**, and **cartographic themes**!

## Option 1: Use StarQuest Studio (No Code Required)

1. Open **[StarQuest Studio](https://starmap.cs.ucr.edu/starquest/create.html)** (or click **`+ Create`** in the top-right bar of the game).
2. Search for a city or pan, zoom, and tilt the label-free 3D map to frame your spot.
3. Add a **Main Clue**, **Hint 1** (geographic region), **Hint 2** (search zone clue), **Fun Fact**, and your optional **`@handle`** for creator credit on the reveal card.
4. Click **`🐙 Submit to Official Game (GitHub)`** to copy the validated JSON and open a pre-filled submission on `https://github.com/tarlaun/starquest`.
5. Maintainers can turn any submission issue into a ready-to-merge Pull Request simply by adding the **`approved`** label (handled automatically by `.github/workflows/issue-to-pr.yml`).

You can also click **`🔗 Copy Playable Link`** to share your custom 1–5 round pack immediately (`#pack=...`) without waiting for a merge!

---

## Option 2: Open a Pull Request Directly

All official rounds live in [`challenges.json`](challenges.json). Pick a pack (`global` or `la-starlet`) or add a new pack object, and append a round entry:

```json
{
  "id": "unique-kebab-id",
  "name": "Landmark or Neighborhood Name",
  "country": "Country or Region",
  "center": [lng, lat],
  "zoom": 13.7,
  "minZoom": 11.0,
  "pitch": 30,
  "bearing": 0,
  "clue": "Describe coastlines, parks, rivers, or building shapes without naming the city.",
  "hints": [
    "Macro Region: Geographic region clue to orient players on the minimap.",
    "Search Zone: Narrower regional cue matching the Hint 2 search circle."
  ],
  "fact": "One-sentence spatial or urban morphology takeaway shown after guessing.",
  "author": "@your-github-handle",
  "starletCode": "starlet.render(dataset='...', bbox=[...], z=14)"
}
```

### Guidelines for Great Rounds
1. **Zero label giveaways:** Your `clue` and `hints` should describe geometry, terrain, coastlines, or urban structure—never the city name.
2. **Give players context to deduce:** Start around `zoom: 13.0–14.2` and set `minZoom` around `10.5–11.4` so players can zoom out enough to spot rivers, harbors, or mountain ridges without seeing continents.
3. **Optional `author` credit:** Include `"author": "@your-handle"` if you'd like attribution shown on the Round Reveal card.
4. **Validate before opening a PR:**

```bash
python3 scripts/validate_challenges.py
node --check map-style.js && node --check app.js && node --check create.js
```
