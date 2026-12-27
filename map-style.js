export const BLIND_BASE_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const GUESS_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const RTL_PLUGIN_URL = 'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.js';
export const GITHUB_REPO_URL = 'https://github.com/tarlaun/starquest';

export function initRTLPlugin() {
  if (typeof maplibregl !== 'undefined' && typeof maplibregl.setRTLTextPlugin === 'function') {
    try {
      maplibregl.setRTLTextPlugin(RTL_PLUGIN_URL, true);
    } catch (e) {
      console.warn('RTL plugin init skipped:', e);
    }
  }
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

export function haversineKm(a, b) {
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

export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString()} km`;
}

export function destinationPoint(lngLat, bearingRad, distKm) {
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

export function buildSearchCircleGeoJSON(targetCenter, radiusKm, seedId) {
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

export function createPinElement(color, label) {
  const wrap = document.createElement('div');
  wrap.style.cssText = `
    width: 18px; height: 18px; border-radius: 50%;
    background: ${color}; border: 3px solid #ffffff;
    box-shadow: 0 0 0 2px ${color}, 0 4px 12px rgba(15,23,42,0.45);
  `;
  wrap.title = label || '';
  return wrap;
}

export function resolveStarletBase(starletEndpoints) {
  const isStarMapHost =
    location.hostname === 'starmap.cs.ucr.edu' ||
    location.hostname === 'www.starmap.cs.ucr.edu';
  const ep = starletEndpoints.la;
  return isStarMapHost ? `${location.origin}${ep.localPrefix}` : ep.remoteFallback;
}

export function getPalette(theme) {
  if (theme === 'dark') {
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

export function buildBlindStyle(round, pack, { baseStyle, theme, is3D, starletEndpoints }) {
  const palette = getPalette(theme);
  const base = structuredClone(baseStyle);
  const isStarletMode = pack.mode !== 'world';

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
    if (isStarletMode && layer['source-layer'] === 'building') continue;

    const l = structuredClone(layer);
    const id = l.id || '';
    const sl = l['source-layer'] || '';

    if (l.type === 'background') {
      l.paint = { 'background-color': palette.bg };
    } else if (id === 'ne2_shaded') {
      l.paint = { ...l.paint, 'raster-opacity': theme === 'dark' ? 0.25 : 0.45 };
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
      if (is3D) {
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

    if (!hillshadeInserted && sl === 'water') {
      filteredLayers.push({
        id: 'terrain-hillshade',
        type: 'hillshade',
        source: 'terrain-dem',
        paint: {
          'hillshade-exaggeration': theme === 'dark' ? 0.35 : 0.42,
          'hillshade-shadow-color': palette.hillshadeShadow,
          'hillshade-highlight-color': palette.hillshadeHighlight,
        },
      });
      hillshadeInserted = true;
    }
  }

  base.layers = filteredLayers;

  if (isStarletMode && Array.isArray(round.starletLayers) && starletEndpoints) {
    const starletBase = resolveStarletBase(starletEndpoints);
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
      if (slCfg.extrude && is3D) {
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

export function renderLegend(cardEl, round, pack, theme) {
  if (!cardEl) return;
  const items = [];
  if (pack.mode === 'world') {
    items.push({ label: 'Water', color: '#6ec1e4', kind: 'box' });
    items.push({ label: 'Forest & Parks', color: '#88cf9e', kind: 'box' });
    items.push({ label: 'Beaches / Desert', color: '#f5df9d', kind: 'box' });
    items.push({ label: 'Highways', color: '#f59e0b', kind: 'line' });
    items.push({ label: 'Rail / Ferry', color: '#7c3aed', kind: 'line' });
    items.push({ label: 'Low-rise', color: theme === 'dark' ? '#64748b' : '#e6ccb2', kind: 'box' });
    items.push({ label: 'Mid-rise', color: theme === 'dark' ? '#38bdf8' : '#f28482', kind: 'box' });
    items.push({ label: 'Tall Towers', color: theme === 'dark' ? '#c084fc' : '#3a86ff', kind: 'box' });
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

  cardEl.innerHTML = items
    .map(
      (it) =>
        `<span class="legend-item"><i class="legend-swatch ${it.kind}" style="background:${it.color}"></i>${it.label}</span>`
    )
    .join('');
}

// ── Compact Custom Multi-Round Pack URL Codec ────────────────────────────────
function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeCustomPack(packObj) {
  const compact = {
    t: String(packObj.name || 'Custom Pack').slice(0, 60),
    a: String(packObj.author || '').slice(0, 40),
    r: (packObj.rounds || []).slice(0, 5).map((r) => ({
      id: r.id,
      n: r.name,
      c: r.country,
      ll: [Number(r.center[0].toFixed(4)), Number(r.center[1].toFixed(4))],
      z: Number((r.zoom || 13.5).toFixed(2)),
      mz: Number((r.minZoom || 10.8).toFixed(2)),
      p: Math.round(r.pitch || 0),
      b: Math.round(r.bearing || 0),
      cl: r.clue,
      h: (r.hints || []).filter(Boolean).slice(0, 2),
      f: r.fact,
    })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  return toBase64Url(bytes);
}

export function decodeCustomPack(encoded) {
  try {
    const bytes = fromBase64Url(encoded.trim());
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || !Array.isArray(data.r) || data.r.length === 0) return null;

    const author = typeof data.a === 'string' ? data.a.trim() : '';
    const rounds = [];
    for (let i = 0; i < Math.min(data.r.length, 5); i++) {
      const item = data.r[i];
      if (
        !Array.isArray(item.ll) ||
        item.ll.length !== 2 ||
        !Number.isFinite(item.ll[0]) ||
        !Number.isFinite(item.ll[1]) ||
        item.ll[0] < -180 ||
        item.ll[0] > 180 ||
        item.ll[1] < -90 ||
        item.ll[1] > 90
      ) {
        return null;
      }
      const name = String(item.n || '').trim();
      const country = String(item.c || '').trim();
      const clue = String(item.cl || '').trim();
      if (!name || !country || !clue) return null;
      const zoom = Number.isFinite(item.z) ? Math.min(17.5, Math.max(4, item.z)) : 13.5;
      const minZoom = Number.isFinite(item.mz) ? Math.min(zoom, Math.max(2, item.mz)) : Math.max(2, zoom - 2.4);
      rounds.push({
        id: String(item.id || `custom-${i + 1}`),
        name,
        country,
        center: [item.ll[0], item.ll[1]],
        zoom,
        minZoom,
        pitch: Number.isFinite(item.p) ? Math.min(60, Math.max(0, item.p)) : 25,
        bearing: Number.isFinite(item.b) ? item.b : 0,
        clue,
        hints: Array.isArray(item.h) ? item.h.map((x) => String(x).trim()).filter(Boolean).slice(0, 2) : [],
        fact: String(item.f || `Custom spatial challenge created for ${name}.`).trim(),
        author,
        starletCode: `starlet.render(bbox=[${(item.ll[0] - 0.03).toFixed(2)}, ${(item.ll[1] - 0.03).toFixed(2)}, ${(item.ll[0] + 0.03).toFixed(2)}, ${(item.ll[1] + 0.03).toFixed(2)}], z=${Math.round(zoom)})`,
      });
    }

    if (rounds.length === 0) return null;
    return {
      id: 'custom-pack',
      name: String(data.t || 'Custom Pack').trim() || 'Custom Pack',
      author,
      isCustom: true,
      mode: 'world',
      dailyCount: rounds.length,
      scoreHalfDistanceKm: 1600,
      searchRadiusKm: 220,
      guessMap: { center: [12, 22], zoom: 1.35, minZoom: 1 },
      rounds,
    };
  } catch {
    return null;
  }
}
