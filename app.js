const BLIND_BASE_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const GUESS_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const RTL_PLUGIN_URL = 'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.js';
const MAX_SCORE_PER_ROUND = 5000;
const HINT_COSTS = [300, 400];

const state = {
  config: null,
  baseStyle: null,
  currentPack: null,
  rounds: [],
  roundIndex: 0,
  totalScore: 0,
  hintsRevealed: 0,
  guessLngLat: null,
  guessMarker: null,
  results: [],
  is3D: true,
  theme: 'light', // 'light' | 'dark'
  blindMap: null,
  guessMap: null,
  revealMap: null,
};

const el = (id) => document.getElementById(id);

// ── Deterministic PRNG for Daily Challenge & Search Zone ─────────────────────
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getTodayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

function pickRounds(pack, forceRandom = false) {
  const pool = [...pack.rounds];
  const count = Math.min(pack.dailyCount || 5, pool.length);
  const seedStr = forceRandom
    ? `${pack.id}-${Date.now()}-${Math.random()}`
    : `${pack.id}-${getTodayUtcKey()}`;
  const rng = mulberry32(hashString(seedStr));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

// ── Geo Math & Scoring ───────────────────────────────────────────────────────
function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString()} km`;
}

function totalHintPenalty(hintsUsed) {
  let sum = 0;
  for (let i = 0; i < hintsUsed; i++) {
    sum += HINT_COSTS[i] ?? 400;
  }
  return sum;
}

function maxPointsAvailable(hintsUsed) {
  return Math.max(1000, MAX_SCORE_PER_ROUND - totalHintPenalty(hintsUsed));
}

function computeScore(distanceKm, halfDistanceKm, hintsUsed) {
  const maxPts = maxPointsAvailable(hintsUsed);
  if (distanceKm <= 0.25) return maxPts;
  return Math.round(maxPts * Math.exp(-distanceKm / halfDistanceKm));
}

function scoreEmoji(pts) {
  if (pts >= 4200) return '🟩';
  if (pts >= 2600) return '🟨';
  if (pts >= 1100) return '🟧';
  return '🟥';
}

function rankForScore(total) {
  if (total >= 23000) return 'Spatial Oracle · Grandmaster Geometer';
  if (total >= 19500) return 'Vector Virtuoso · Precision Cartographer';
  if (total >= 15000) return 'Tile Navigator · Sharp Eye';
  if (total >= 10000) return 'Field Explorer · Getting Closer';
  return 'Cartographic Rookie · Keep Zooming';
}

function destinationPoint(lngLat, bearingRad, distKm) {
  const R = 6371;
  const d = distKm / R;
  const lat1 = (lngLat[1] * Math.PI) / 180;
  const lon1 = (lngLat[0] * Math.PI) / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) +
      Math.cos(lat1) * Math.sin(d) * Math.cos(bearingRad)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}

function buildSearchCircleGeoJSON(targetCenter, radiusKm, seedId) {
  const rng = mulberry32(hashString(`${seedId}-${getTodayUtcKey()}`));
  const offsetAngle = rng() * Math.PI * 2;
  const offsetDist = radiusKm * (0.22 + rng() * 0.35);
  const center = destinationPoint(targetCenter, offsetAngle, offsetDist);

  const coords = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    coords.push(destinationPoint(center, angle, radiusKm));
  }
  return {
    center,
    geojson: {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [coords] },
    },
  };
}

// ── Endpoint Helpers ─────────────────────────────────────────────────────────
function resolveStarletBase(mode) {
  const isStarMapHost =
    location.hostname === 'starmap.cs.ucr.edu' ||
    location.hostname === 'www.starmap.cs.ucr.edu';
  const ep =
    mode === 'starlet-riverside'
      ? state.config.starletEndpoints.riverside
      : state.config.starletEndpoints.la;
  return isStarMapHost ? `${location.origin}${ep.localPrefix}` : ep.remoteFallback;
}

// ── Rich Characteristic Cartography + Terrain Hillshade (Zero Labels!) ───────
function getPalette() {
  if (state.theme === 'dark') {
    return {
      bg: '#0b1120',
      water: '#0e4166',
      waterLine: '#2171a8',
      park: '#154d3b',
      wood: '#103b2e',
      grass: '#184b36',
      sand: '#4b4027',
      wetland: '#133d42',
      ice: '#334e68',
      pitch: '#166534',
      residential: '#131d31',
      civic: '#232946',
      aeroway: '#334155',
      road: '#26354d',
      roadMajor: '#f59e0b',
      rail: '#a78bfa',
      buildingEdge: '#0f172a',
      hillshadeShadow: '#020617',
      hillshadeHighlight: '#334155',
      buildingRamp: [
        'interpolate',
        ['linear'],
        ['coalesce', ['get', 'render_height'], 6],
        0, '#64748b',
        12, '#38bdf8',
        30, '#818cf8',
        80, '#c084fc',
      ],
    };
  }
  return {
    bg: '#f7f5ef',
    water: '#6ec1e4',
    waterLine: '#3a9ad9',
    park: '#a3dfb8',
    wood: '#88cf9e',
    grass: '#c7ecc6',
    sand: '#f5df9d',
    wetland: '#9ad3cb',
    ice: '#e8f4f8',
    pitch: '#6ee7b7',
    residential: '#efeae0',
    civic: '#fde68a',
    aeroway: '#cbd5e1',
    road: '#ffffff',
    roadMajor: '#f59e0b',
    rail: '#7c3aed',
    buildingEdge: '#94a3b8',
    hillshadeShadow: '#475569',
    hillshadeHighlight: '#ffffff',
    buildingRamp: [
      'interpolate',
      ['linear'],
      ['coalesce', ['get', 'render_height'], 6],
      0, '#e6ccb2',
      12, '#f28482',
      30, '#3a86ff',
      80, '#6d28d9',
    ],
  };
}

function getStarletHeightRamp() {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['to-number', ['get', 'height']], 5],
    0, '#ddb892',
    8, '#f28482',
    24, '#2563eb',
    65, '#7c3aed',
  ];
}

function getDamageColorExpr() {
  return [
    'match',
    ['get', 'damage'],
    'Destroyed', '#dc2626',
    'Major damage', '#f97316',
    'Minor damage', '#eab308',
    'Affected', '#8b5cf6',
    'No damage', '#10b981',
    '#64748b',
  ];
}

function buildBlindStyle(round, pack) {
  const palette = getPalette();
  const base = structuredClone(state.baseStyle);
  const isStarletMode = pack.mode !== 'world';

  // Add Terrarium DEM source for real mountain / valley / coastal relief shading
  base.sources['terrain-dem'] = {
    type: 'raster-dem',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 15,
  };

  const filteredLayers = [];
  let hillshadeInserted = false;

  for (const layer of base.layers) {
    if (layer.type === 'symbol') continue;
    if (layer['source-layer'] === 'boundary') continue;

    // In Starlet live modes, hide OpenMapTiles buildings so Starlet MVT layers shine.
    if (isStarletMode && layer['source-layer'] === 'building') continue;

    const l = structuredClone(layer);
    const id = l.id || '';
    const sl = l['source-layer'] || '';

    if (l.type === 'background') {
      l.paint = { 'background-color': palette.bg };
    } else if (id === 'ne2_shaded') {
      l.paint = { ...l.paint, 'raster-opacity': state.theme === 'dark' ? 0.25 : 0.45 };
    } else if (sl === 'water') {
      l.paint = { ...l.paint, 'fill-color': palette.water, 'fill-opacity': 0.96 };
    } else if (sl === 'waterway') {
      l.paint = { ...l.paint, 'line-color': palette.waterLine };
    } else if (sl === 'park') {
      if (l.type === 'fill') {
        l.paint = {
          ...l.paint,
          'fill-color': palette.park,
          'fill-opacity': isStarletMode ? 0.55 : 0.85,
        };
      } else if (l.type === 'line') {
        l.paint = { ...l.paint, 'line-color': '#52b788', 'line-opacity': 0.55 };
      }
    } else if (sl === 'landcover') {
      let lcColor = palette.grass;
      if (id.includes('wood') || id.includes('forest')) lcColor = palette.wood;
      else if (id.includes('sand')) lcColor = palette.sand;
      else if (id.includes('wetland')) lcColor = palette.wetland;
      else if (id.includes('ice')) lcColor = palette.ice;
      l.paint = {
        ...l.paint,
        'fill-color': lcColor,
        'fill-opacity': isStarletMode ? 0.45 : 0.8,
      };
    } else if (sl === 'landuse') {
      let luColor = palette.residential;
      if (id.includes('pitch') || id.includes('track')) luColor = palette.pitch;
      else if (id.includes('school') || id.includes('hospital')) luColor = palette.civic;
      l.paint = {
        ...l.paint,
        'fill-color': luColor,
        'fill-opacity': isStarletMode ? 0.4 : 0.72,
      };
    } else if (sl === 'aeroway') {
      if (l.type === 'fill') {
        l.paint = { ...l.paint, 'fill-color': palette.aeroway, 'fill-opacity': 0.82 };
      } else {
        l.paint = { ...l.paint, 'line-color': '#475569' };
      }
    } else if (sl === 'transportation') {
      const isRail = /rail|transit|ferry/.test(id);
      const isMajor = /motorway|trunk|primary/.test(id);
      if (l.type === 'line') {
        l.paint = {
          ...l.paint,
          'line-color': isRail
            ? palette.rail
            : isMajor
              ? palette.roadMajor
              : palette.road,
          'line-opacity': isStarletMode ? (isMajor ? 0.75 : 0.55) : 0.94,
        };
      } else if (l.type === 'fill') {
        l.paint = { ...l.paint, 'fill-color': palette.road, 'fill-opacity': 0.7 };
      }
    } else if (sl === 'building') {
      l.minzoom = Math.min(l.minzoom ?? 12, 12);
      if (state.is3D) {
        l.type = 'fill-extrusion';
        l.paint = {
          'fill-extrusion-color': palette.buildingRamp,
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        };
      } else {
        l.type = 'fill';
        l.paint = {
          'fill-color': palette.buildingRamp,
          'fill-opacity': 0.92,
          'fill-outline-color': palette.buildingEdge,
        };
      }
    }

    filteredLayers.push(l);

    // Insert terrain hillshade right before transportation/buildings
    if (!hillshadeInserted && sl === 'water') {
      filteredLayers.push({
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'terrain-dem',
        paint: {
          'hillshade-exaggeration': state.theme === 'dark' ? 0.35 : 0.42,
          'hillshade-shadow-color': palette.hillshadeShadow,
          'hillshade-highlight-color': palette.hillshadeHighlight,
        },
      });
      hillshadeInserted = true;
    }
  }

  base.layers = filteredLayers;

  if (isStarletMode && Array.isArray(round.starletLayers)) {
    const starletBase = resolveStarletBase(pack.mode);
    round.starletLayers.forEach((slCfg, idx) => {
      const srcId = `starlet-src-${idx}`;
      const prefix = `starlet-lyr-${idx}`;
      base.sources[srcId] = {
        type: 'vector',
        tiles: [`${starletBase}/${encodeURIComponent(slCfg.dataset)}/{z}/{x}/{y}.mvt`],
        minzoom: 0,
        maxzoom: 14,
      };

      const polyFillColor = slCfg.heightColor ? getStarletHeightRamp() : slCfg.color;
      if (slCfg.extrude && state.is3D) {
        base.layers.push({
          id: `${prefix}-extrude`,
          type: 'fill-extrusion',
          source: srcId,
          'source-layer': 'layer0',
          filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
          paint: {
            'fill-extrusion-color': polyFillColor,
            'fill-extrusion-opacity': slCfg.opacity ?? 0.9,
            'fill-extrusion-height': ['coalesce', ['to-number', ['get', 'height']], 8],
            'fill-extrusion-base': 0,
          },
        });
      } else {
        base.layers.push({
          id: `${prefix}-fill`,
          type: 'fill',
          source: srcId,
          'source-layer': 'layer0',
          filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
          paint: {
            'fill-color': polyFillColor,
            'fill-opacity': slCfg.opacity ?? 0.82,
            'fill-outline-color': 'rgba(15, 23, 42, 0.25)',
          },
        });
      }

      base.layers.push({
        id: `${prefix}-line`,
        type: 'line',
        source: srcId,
        'source-layer': 'layer0',
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': slCfg.color,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 4.5],
          'line-opacity': slCfg.opacity ?? 0.92,
        },
      });

      base.layers.push({
        id: `${prefix}-point`,
        type: 'circle',
        source: srcId,
        'source-layer': 'layer0',
        filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
        paint: {
          'circle-color': slCfg.damageColor ? getDamageColorExpr() : slCfg.color,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 5.5],
          'circle-opacity': slCfg.opacity ?? 0.95,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
        },
      });
    });
  }

  return base;
}

// ── Legend & Game Pips ───────────────────────────────────────────────────────
function renderLegend(round, pack) {
  const card = el('legendCard');
  const items = [];
  if (pack.mode === 'world') {
    items.push({ label: 'Water', color: '#6ec1e4', kind: 'box' });
    items.push({ label: 'Forest & Parks', color: '#88cf9e', kind: 'box' });
    items.push({ label: 'Beaches / Desert', color: '#f5df9d', kind: 'box' });
    items.push({ label: 'Highways', color: '#f59e0b', kind: 'line' });
    items.push({ label: 'Rail / Ferry', color: '#7c3aed', kind: 'line' });
    items.push({ label: 'Low-rise', color: state.theme === 'dark' ? '#64748b' : '#e6ccb2', kind: 'box' });
    items.push({ label: 'Mid-rise', color: state.theme === 'dark' ? '#38bdf8' : '#f28482', kind: 'box' });
    items.push({ label: 'Tall Towers', color: state.theme === 'dark' ? '#c084fc' : '#3a86ff', kind: 'box' });
  } else {
    items.push({ label: 'Water', color: '#6ec1e4', kind: 'box' });
    items.push({ label: 'Highways', color: '#f59e0b', kind: 'line' });
    (round.starletLayers || []).forEach((l) => {
      if (l.heightColor) {
        items.push({ label: `${l.label} (low→tall)`, color: '#2563eb', kind: 'box' });
      } else if (l.damageColor) {
        items.push({ label: 'Destroyed', color: '#dc2626', kind: 'round' });
        items.push({ label: 'Major/Minor', color: '#f97316', kind: 'round' });
        items.push({ label: 'No damage', color: '#10b981', kind: 'round' });
      } else {
        items.push({ label: l.label || l.dataset, color: l.color, kind: 'box' });
      }
    });
  }

  card.innerHTML = items
    .map(
      (it) =>
        `<span class="legend-item"><i class="legend-swatch ${it.kind}" style="background:${it.color}"></i>${it.label}</span>`
    )
    .join('');
}

function renderRoundPips() {
  const wrap = el('roundPips');
  wrap.innerHTML = '';
  for (let i = 0; i < state.rounds.length; i++) {
    const pip = document.createElement('span');
    pip.className = 'round-pip';
    if (i < state.results.length) {
      const pts = state.results[i].pts;
      pip.classList.add(pts >= 4000 ? 'good' : pts >= 2200 ? 'mid' : 'far');
    } else if (i === state.roundIndex) {
      pip.classList.add('current');
    }
    wrap.appendChild(pip);
  }
}

function updateMaxPtsPill() {
  const maxPts = maxPointsAvailable(state.hintsRevealed);
  el('maxPtsPill').textContent = `${maxPts.toLocaleString()} pts max`;
}

// ── UI Helpers ───────────────────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2400);
}

function createPinElement(color, label) {
  const wrap = document.createElement('div');
  wrap.style.cssText = `
    width: 18px; height: 18px; border-radius: 50%;
    background: ${color}; border: 3px solid #ffffff;
    box-shadow: 0 0 0 2px ${color}, 0 4px 12px rgba(15,23,42,0.45);
  `;
  wrap.title = label || '';
  return wrap;
}

function clearSearchZoneOnGuessMap() {
  if (!state.guessMap) return;
  if (state.guessMap.getLayer('hint-zone-outline')) state.guessMap.removeLayer('hint-zone-outline');
  if (state.guessMap.getLayer('hint-zone-fill')) state.guessMap.removeLayer('hint-zone-fill');
  if (state.guessMap.getSource('hint-zone')) state.guessMap.removeSource('hint-zone');
}

function showSearchZoneOnGuessMap(round, pack) {
  if (!state.guessMap) return;
  clearSearchZoneOnGuessMap();
  const radiusKm = pack.searchRadiusKm || 200;
  const { geojson } = buildSearchCircleGeoJSON(round.center, radiusKm, round.id);

  const addZone = () => {
    state.guessMap.addSource('hint-zone', { type: 'geojson', data: geojson });
    state.guessMap.addLayer({
      id: 'hint-zone-fill',
      type: 'fill',
      source: 'hint-zone',
      paint: {
        'fill-color': '#f59e0b',
        'fill-opacity': 0.18,
      },
    });
    state.guessMap.addLayer({
      id: 'hint-zone-outline',
      type: 'line',
      source: 'hint-zone',
      paint: {
        'line-color': '#d97706',
        'line-width': 2.2,
        'line-dasharray': [3, 2],
      },
    });

    const ring = geojson.geometry.coordinates[0];
    const bounds = new maplibregl.LngLatBounds();
    ring.forEach((pt) => bounds.extend(pt));
    state.guessMap.fitBounds(bounds, { padding: 28, duration: 600 });
  };

  if (state.guessMap.isStyleLoaded()) {
    addZone();
  } else {
    state.guessMap.once('load', addZone);
  }
}

function updateHintButtonLabel(round) {
  const btn = el('hintBtn');
  const totalHints = round.hints ? round.hints.length : 0;
  if (state.hintsRevealed >= totalHints) {
    btn.disabled = true;
    btn.textContent = 'All hints used for this round';
    return;
  }
  btn.disabled = false;
  const nextCost = HINT_COSTS[state.hintsRevealed] ?? 400;
  if (state.hintsRevealed === 0) {
    btn.innerHTML = `Reveal Hint 1: Geographic Clue <span class="hint-cost">(-${nextCost} max pts)</span>`;
  } else {
    btn.innerHTML = `Reveal Hint 2: Show Search Zone on Map <span class="hint-cost">(-${nextCost} max pts)</span>`;
  }
}

// ── Game Flow ────────────────────────────────────────────────────────────────
function renderPackButtons() {
  const nav = el('packSwitcher');
  nav.innerHTML = '';
  state.config.packs.forEach((pack) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pack-btn${state.currentPack?.id === pack.id ? ' active' : ''}`;
    btn.innerHTML = `<span>${pack.name}</span><span class="pack-badge">${pack.badge}</span>`;
    btn.addEventListener('click', () => startPack(pack.id, false));
    nav.appendChild(btn);
  });
}

function startPack(packId, forceRandom = false) {
  const pack = state.config.packs.find((p) => p.id === packId) || state.config.packs[0];
  state.currentPack = pack;
  state.rounds = pickRounds(pack, forceRandom);
  state.roundIndex = 0;
  state.totalScore = 0;
  state.results = [];

  el('revealOverlay').classList.add('hidden');
  el('summaryOverlay').classList.add('hidden');
  renderPackButtons();
  loadRound();
}

function loadRound() {
  const round = state.rounds[state.roundIndex];
  const pack = state.currentPack;
  state.hintsRevealed = 0;
  state.guessLngLat = null;
  if (state.guessMarker) {
    state.guessMarker.remove();
    state.guessMarker = null;
  }
  clearSearchZoneOnGuessMap();

  el('hudRound').textContent = `${state.roundIndex + 1} / ${state.rounds.length}`;
  el('hudScore').textContent = state.totalScore.toLocaleString();
  el('packModeLabel').textContent = `🧭 ROUND ${state.roundIndex + 1} MISSION`;
  renderRoundPips();
  updateMaxPtsPill();

  el('cluePrimary').textContent = round.clue;
  el('hintsList').innerHTML = '';
  updateHintButtonLabel(round);
  renderLegend(round, pack);

  el('guessPrompt').textContent = 'Click the map to place your pin';
  const submitBtn = el('submitGuessBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Place a pin to guess';

  if (state.guessMap) {
    state.guessMap.jumpTo({
      center: pack.guessMap.center,
      zoom: pack.guessMap.zoom,
    });
    state.guessMap.setMinZoom(pack.guessMap.minZoom ?? 1);
  }

  const blindStyle = buildBlindStyle(round, pack);
  if (!state.blindMap) {
    state.blindMap = new maplibregl.Map({
      container: 'blindMap',
      style: blindStyle,
      center: round.center,
      zoom: round.zoom,
      minZoom: round.minZoom,
      maxZoom: 18,
      pitch: state.is3D ? round.pitch || 0 : 0,
      bearing: round.bearing || 0,
      attributionControl: false,
    });
    state.blindMap.addControl(
      new maplibregl.NavigationControl({ showCompass: true, showZoom: false }),
      'top-right'
    );
  } else {
    state.blindMap.setStyle(blindStyle);
    state.blindMap.setMinZoom(round.minZoom);
    state.blindMap.jumpTo({
      center: round.center,
      zoom: round.zoom,
      pitch: state.is3D ? round.pitch || 0 : 0,
      bearing: round.bearing || 0,
    });
  }
}

function revealHint() {
  const round = state.rounds[state.roundIndex];
  if (!round.hints || state.hintsRevealed >= round.hints.length) return;
  const text = round.hints[state.hintsRevealed];
  const div = document.createElement('div');
  div.className = 'hint-item';
  div.textContent = text;
  el('hintsList').appendChild(div);
  state.hintsRevealed++;
  updateMaxPtsPill();

  if (state.hintsRevealed === 2) {
    showSearchZoneOnGuessMap(round, state.currentPack);
    showToast('Search zone highlighted on your guess map!');
  }

  updateHintButtonLabel(round);
}

function submitGuess() {
  if (!state.guessLngLat) return;
  const round = state.rounds[state.roundIndex];
  const pack = state.currentPack;
  const guessCoords = [state.guessLngLat.lng, state.guessLngLat.lat];
  const distKm = haversineKm(guessCoords, round.center);
  const pts = computeScore(distKm, pack.scoreHalfDistanceKm, state.hintsRevealed);
  const emoji = scoreEmoji(pts);

  state.totalScore += pts;
  el('hudScore').textContent = state.totalScore.toLocaleString();

  state.results.push({
    round,
    guessCoords,
    distKm,
    pts,
    emoji,
    hintsUsed: state.hintsRevealed,
  });

  renderRoundPips();
  showReveal(round, guessCoords, distKm, pts, emoji);
}

function revealMoodText(pts) {
  if (pts >= 4500) return 'BULLSEYE! SHARP EYE';
  if (pts >= 3500) return 'GREAT SPOT!';
  if (pts >= 2000) return 'CLOSE ENOUGH!';
  return 'NICE TRY!';
}

function showReveal(round, guessCoords, distKm, pts, emoji) {
  el('revealRoundLabel').textContent = `ROUND ${state.roundIndex + 1} · ${revealMoodText(pts)}`;
  el('revealLocationName').textContent = round.name;
  el('revealCountry').textContent = round.country;
  el('revealEmoji').textContent = emoji;
  el('revealPoints').textContent = `+${pts.toLocaleString()}`;
  el('revealDistance').textContent = `${formatDistance(distKm)} away`;
  el('revealFact').textContent = round.fact;
  el('revealCode').textContent = round.starletCode || '';

  const demoLink = el('exploreDemoLink');
  const [lng, lat] = round.center;
  const centerHash = `#center=${lat.toFixed(5)},${lng.toFixed(5)}&zoom=${(round.zoom || 13).toFixed(2)}`;
  if (state.currentPack.mode === 'starlet-riverside') {
    const ds = (round.starletLayers || []).map((l) => encodeURIComponent(l.dataset)).join(',');
    demoLink.href = `../riverside/map.html?datasets=${ds}${centerHash}`;
    demoLink.textContent = 'Explore Layers in Riverside ↗';
  } else if (state.currentPack.mode === 'starlet-la') {
    const ds = (round.starletLayers || []).map((l) => encodeURIComponent(l.dataset)).join(',');
    demoLink.href = `../demo/?datasets=${ds}${centerHash}`;
    demoLink.textContent = 'Explore Layers in StarMap ↗';
  } else {
    demoLink.href = `../demo/?datasets=states_provinces#center=${lat.toFixed(5)},${lng.toFixed(5)}&zoom=5.50`;
    demoLink.textContent = 'Explore Region in StarMap ↗';
  }

  const nextBtn = el('nextRoundBtn');
  nextBtn.textContent =
    state.roundIndex + 1 < state.rounds.length ? 'Next Round →' : 'See Final Score →';

  el('revealOverlay').classList.remove('hidden');

  if (state.revealMap) {
    state.revealMap.remove();
    state.revealMap = null;
  }
  state.revealMap = new maplibregl.Map({
    container: 'revealMap',
    style: GUESS_MAP_STYLE_URL,
    center: round.center,
    zoom: 4,
    attributionControl: false,
  });

  state.revealMap.on('load', () => {
    state.revealMap.addSource('reveal-line', {
      type: 'geojson',
      data: {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [guessCoords, round.center],
        },
      },
    });
    state.revealMap.addLayer({
      id: 'reveal-line-layer',
      type: 'line',
      source: 'reveal-line',
      paint: {
        'line-color': '#2563eb',
        'line-width': 3,
        'line-dasharray': [2, 2],
      },
    });

    new maplibregl.Marker({ element: createPinElement('#2563eb', 'Your Guess') })
      .setLngLat(guessCoords)
      .addTo(state.revealMap);
    new maplibregl.Marker({ element: createPinElement('#059669', round.name) })
      .setLngLat(round.center)
      .addTo(state.revealMap);

    const bounds = new maplibregl.LngLatBounds();
    bounds.extend(guessCoords);
    bounds.extend(round.center);
    state.revealMap.fitBounds(bounds, { padding: 55, maxZoom: 13, duration: 550 });
  });
}

function advanceRound() {
  el('revealOverlay').classList.add('hidden');
  if (state.roundIndex + 1 < state.rounds.length) {
    state.roundIndex++;
    loadRound();
  } else {
    showSummary();
  }
}

function buildShareText() {
  const pack = state.currentPack;
  const emojis = state.results.map((r) => r.emoji).join('');
  const totalHints = state.results.reduce((acc, r) => acc + r.hintsUsed, 0);
  const tag = pack.id === 'daily' ? `Daily (${getTodayUtcKey()})` : pack.name;
  const hintLabel = totalHints === 0 ? 'no hints' : `${totalHints} hint${totalHints > 1 ? 's' : ''}`;
  return [
    `🛰️ StarQuest ${tag} — ${state.totalScore.toLocaleString()} / 25,000`,
    `${emojis} (${hintLabel})`,
    `Can you recognize places from terrain, coastlines & building heights with zero labels?`,
    `Play: https://starmap.cs.ucr.edu/starquest/`,
  ].join('\n');
}

function showSummary() {
  const pack = state.currentPack;
  el('summaryPackName').textContent = `${pack.name.toUpperCase()} COMPLETE`;
  el('summaryTotalScore').textContent = state.totalScore.toLocaleString();
  el('summaryRank').textContent = rankForScore(state.totalScore);
  el('summaryEmojiRow').textContent = state.results.map((r) => r.emoji).join(' ');

  const list = el('summaryRoundsList');
  list.innerHTML = '';
  state.results.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'summary-row';
    row.innerHTML = `
      <span>${r.emoji} <strong>#${i + 1}</strong> ${r.round.name}</span>
      <span class="summary-row-meta">${formatDistance(r.distKm)} · +${r.pts.toLocaleString()}</span>
    `;
    list.appendChild(row);
  });

  const bestKey = `starquest_best_${pack.id}`;
  const prevBest = Number(localStorage.getItem(bestKey) || 0);
  const best = Math.max(prevBest, state.totalScore);
  localStorage.setItem(bestKey, String(best));
  el('dailyBestBadge').textContent = `Personal Best: ${best.toLocaleString()}`;

  el('shareTextPreview').textContent = buildShareText();
  el('summaryOverlay').classList.remove('hidden');
}

// ── Init & Event Wiring ──────────────────────────────────────────────────────
function initGuessMap() {
  const pack = state.currentPack;
  state.guessMap = new maplibregl.Map({
    container: 'guessMap',
    style: GUESS_MAP_STYLE_URL,
    center: pack.guessMap.center,
    zoom: pack.guessMap.zoom,
    minZoom: pack.guessMap.minZoom ?? 1,
    attributionControl: false,
  });

  state.guessMap.on('click', (e) => {
    state.guessLngLat = e.lngLat;
    if (state.guessMarker) {
      state.guessMarker.setLngLat(e.lngLat);
    } else {
      state.guessMarker = new maplibregl.Marker({
        element: createPinElement('#2563eb', 'Your Guess'),
      })
        .setLngLat(e.lngLat)
        .addTo(state.guessMap);
    }
    el('guessPrompt').textContent = `${e.lngLat.lat.toFixed(3)}, ${e.lngLat.lng.toFixed(3)}`;
    const btn = el('submitGuessBtn');
    btn.disabled = false;
    btn.textContent = 'Lock In Guess (Space)';
  });

  const ro = new ResizeObserver(() => {
    if (state.guessMap) state.guessMap.resize();
  });
  ro.observe(el('guessMapContainer'));
}

function toggle3D() {
  state.is3D = !state.is3D;
  el('toggle3DBtn').classList.toggle('active', state.is3D);
  if (!state.blindMap) return;
  const round = state.rounds[state.roundIndex];
  const style = buildBlindStyle(round, state.currentPack);
  state.blindMap.setStyle(style);
  state.blindMap.easeTo({
    pitch: state.is3D ? round.pitch || 35 : 0,
    duration: 450,
  });
}

function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', state.theme === 'dark' ? 'dark' : '');
  const btn = el('toggleThemeBtn');
  btn.textContent = state.theme === 'dark' ? 'Light Mode' : 'Dark Mode';
  btn.classList.toggle('active', state.theme === 'dark');
  if (!state.blindMap) return;
  const round = state.rounds[state.roundIndex];
  state.blindMap.setStyle(buildBlindStyle(round, state.currentPack));
  renderLegend(round, state.currentPack);
}

function recenterBlindMap() {
  if (!state.blindMap) return;
  const round = state.rounds[state.roundIndex];
  state.blindMap.flyTo({
    center: round.center,
    zoom: round.zoom,
    pitch: state.is3D ? round.pitch || 0 : 0,
    bearing: round.bearing || 0,
    duration: 500,
  });
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    showToast('Copy failed — select and copy manually.');
  }
}

async function bootstrap() {
  try {
    // Fix Arabic / Hebrew / RTL label shaping in MapLibre guess & reveal maps
    if (typeof maplibregl.setRTLTextPlugin === 'function') {
      try {
        maplibregl.setRTLTextPlugin(RTL_PLUGIN_URL, true);
      } catch (e) {
        console.warn('RTL plugin init skipped:', e);
      }
    }

    const [cfgRes, styleRes] = await Promise.all([
      fetch('challenges.json'),
      fetch(BLIND_BASE_STYLE_URL),
    ]);
    state.config = await cfgRes.json();
    state.baseStyle = await styleRes.json();

    el('toggle3DBtn').classList.toggle('active', state.is3D);

    startPack('daily', false);
    initGuessMap();

    el('hintBtn').addEventListener('click', revealHint);
    el('submitGuessBtn').addEventListener('click', submitGuess);
    el('nextRoundBtn').addEventListener('click', advanceRound);
    el('toggle3DBtn').addEventListener('click', toggle3D);
    el('toggleThemeBtn').addEventListener('click', toggleTheme);
    el('recenterBtn').addEventListener('click', recenterBlindMap);

    el('clueToggleBtn').addEventListener('click', () => {
      const card = el('clueCard');
      const collapsed = card.classList.toggle('collapsed');
      el('clueToggleBtn').textContent = collapsed ? '+' : '−';
      el('clueToggleBtn').setAttribute('aria-expanded', String(!collapsed));
    });

    el('expandMapBtn').addEventListener('click', () => {
      el('guessDock').classList.toggle('expanded');
    });

    el('copyCodeBtn').addEventListener('click', () =>
      copyText(el('revealCode').textContent, 'Copied Starlet snippet!')
    );
    el('copyShareBtn').addEventListener('click', () =>
      copyText(buildShareText(), 'Copied LinkedIn / Share Card!')
    );
    el('playAgainBtn').addEventListener('click', () =>
      startPack(state.currentPack.id, true)
    );

    el('aboutBtn').addEventListener('click', () =>
      el('aboutOverlay').classList.remove('hidden')
    );
    el('closeAboutBtn').addEventListener('click', () =>
      el('aboutOverlay').classList.add('hidden')
    );
    el('aboutOverlay').addEventListener('click', (e) => {
      if (e.target === el('aboutOverlay')) el('aboutOverlay').classList.add('hidden');
    });

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        if (!el('revealOverlay').classList.contains('hidden')) {
          e.preventDefault();
          advanceRound();
        } else if (state.guessLngLat) {
          e.preventDefault();
          submitGuess();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        recenterBlindMap();
      } else if (e.key === '3') {
        toggle3D();
      } else if (e.key === 't' || e.key === 'T') {
        toggleTheme();
      } else if (e.key === 'h' || e.key === 'H') {
        revealHint();
      } else if (e.key === 'Escape') {
        el('aboutOverlay').classList.add('hidden');
      }
    });
  } catch (err) {
    console.error(err);
    el('cluePrimary').textContent =
      'Failed to load map styles or challenge packs. Please refresh.';
  }
}

bootstrap();
