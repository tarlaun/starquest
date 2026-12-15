# Contributing to StarQuest

Contributions are welcome—especially new **challenge rounds**, **regional Starlet packs**, **accessibility improvements**, and **visual themes**!

## Adding a New Round

All rounds live in [`challenges.json`](challenges.json). Pick the pack (`daily`, `la-starlet`, or `riverside-starlet`) or add a new pack object, and append a round entry:

```json
{
  "id": "unique-kebab-id",
  "name": "Landmark or Neighborhood Name",
  "country": "Country or Region",
  "center": [lng, lat],
  "zoom": 14.5,
  "minZoom": 12.5,
  "pitch": 30,
  "bearing": 0,
  "clue": "Geometry: Describe the spatial shape without naming the city.",
  "hints": [
    "Catalyst Schema: Quantitative or structural clue.",
    "Region Clue: Geographic region clue without giving away the exact city."
  ],
  "fact": "One-sentence spatial or urban morphology takeaway shown after guessing.",
  "starletCode": "starlet.render(dataset='...', z=14)"
}
```

### Guidelines for Great Rounds
1. **No label giveaways:** Your `clue` and `hints` should describe geometry, density, coastlines, or dataset schema—never the city name.
2. **Test `minZoom`:** Ensure players can zoom in to inspect details (`maxZoom` is 18) but cannot zoom out so far that continents give away the answer immediately.
3. **Validate before opening a PR:**

```bash
python3 scripts/validate_challenges.py
```
