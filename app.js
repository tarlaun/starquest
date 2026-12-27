import {
  BLIND_BASE_STYLE_URL,
  GUESS_MAP_STYLE_URL,
  initRTLPlugin,
  hashString,
  mulberry32,
  getTodayUtcKey,
  haversineKm,
  formatDistance,
  buildSearchCircleGeoJSON,
  createPinElement,
  buildBlindStyle,
  renderLegend,
  decodeCustomPack,
} from './map-style.js?v=20261227';

const MAX_SCORE_PER_ROUND = 5000;
const HINT_COSTS = [300, 400];

const state = {
  config: null,
  baseStyle: null,
  serverMode: false,
  sessionId: null,
  customPack: null,
  currentPack: null,
  rounds: [],
  roundIndex: 0,
  totalScore: 0,
  hintsRevealed: 0,
  guessLngLat: null,
  guessMarker: null,
  roundSubmitted: false,
  results: [],
  is3D: true,
  theme: 'light', // 'light' | 'dark'
  blindMap: null,
  guessMap: null,
  revealMap: null,
};

const el = (id) => document.getElementById(id);

function pickRounds(pack, forceRandom = false) {
  if (pack.isCustom) {
    return [...pack.rounds];
  }
  const pool = [...pack.rounds];
  const count = Math.min(pack.dailyCount || 5, pool.length);
  const seedStr =
    forceRandom || pack.id === 'global'
      ? `${pack.id}-${Date.now()}-${Math.random()}`
      : `${pack.id}-${getTodayUtcKey()}`;
  const rng = mulberry32(hashString(seedStr));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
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

function rankForScore(total, maxTotal) {
  const ratio = maxTotal > 0 ? total / maxTotal : 0;
  if (ratio >= 0.92) return 'Spatial Oracle · Grandmaster Geometer';
  if (ratio >= 0.78) return 'Vector Virtuoso · Precision Cartographer';
  if (ratio >= 0.6) return 'Tile Navigator · Sharp Eye';
  if (ratio >= 0.4) return 'Field Explorer · Getting Closer';
  return 'Cartographic Rookie · Keep Zooming';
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

let toastTimer = null;
function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2400);
}

function clearSearchZoneOnGuessMap() {
  if (!state.guessMap) return;
  if (state.guessMap.getLayer('hint-zone-outline')) state.guessMap.removeLayer('hint-zone-outline');
  if (state.guessMap.getLayer('hint-zone-fill')) state.guessMap.removeLayer('hint-zone-fill');
  if (state.guessMap.getSource('hint-zone')) state.guessMap.removeSource('hint-zone');
}

function drawSearchZoneGeoJSON(geojson) {
  if (!state.guessMap || !geojson) return;
  clearSearchZoneOnGuessMap();

  const addZone = () => {
    state.guessMap.addSource('hint-zone', { type: 'geojson', data: geojson });
    state.guessMap.addLayer({
      id: 'hint-zone-fill',
      type: 'fill',
      source: 'hint-zone',
      paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.18 },
    });
    state.guessMap.addLayer({
      id: 'hint-zone-outline',
      type: 'line',
      source: 'hint-zone',
      paint: { 'line-color': '#d97706', 'line-width': 2.2, 'line-dasharray': [3, 2] },
    });

    const ring = geojson.geometry.coordinates[0];
    const bounds = new maplibregl.LngLatBounds();
    ring.forEach((pt) => bounds.extend(pt));
    state.guessMap.fitBounds(bounds, { padding: 28, duration: 600 });
  };

  if (state.guessMap.isStyleLoaded()) addZone();
  else state.guessMap.once('load', addZone);
}

function getHintCount(round) {
  if (typeof round.hintCount === 'number') return round.hintCount;
  return round.hints ? round.hints.length : 0;
}

function updateHintButtonLabel(round) {
  const btn = el('hintBtn');
  const totalHints = getHintCount(round);
  if (state.hintsRevealed >= totalHints) {
    btn.disabled = true;
    btn.textContent = totalHints === 0 ? 'No hints in this round' : 'All hints used for this round';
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
function getAllPacks() {
  return state.customPack ? [state.customPack, ...state.config.packs] : state.config.packs;
}

function renderPackButtons() {
  const nav = el('packSwitcher');
  nav.innerHTML = '';
  getAllPacks().forEach((pack) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pack-btn${state.currentPack?.id === pack.id ? ' active' : ''}`;
    if (pack.isCustom) {
      btn.innerHTML = `<span>✨ ${pack.name}</span>`;
    } else if (pack.badge) {
      btn.innerHTML = `<span>${pack.name}</span><span class="pack-badge">${pack.badge}</span>`;
    } else {
      btn.innerHTML = `<span>${pack.name}</span>`;
    }
    btn.addEventListener('click', () => startPack(pack.id, false));
    nav.appendChild(btn);
  });
}

async function startPack(packId, forceRandom = false) {
  const pack = getAllPacks().find((p) => p.id === packId) || state.config.packs[0];
  state.currentPack = pack;
  state.sessionId = null;
  state.roundIndex = 0;
  state.totalScore = 0;
  state.roundSubmitted = false;
  state.results = [];

  if (state.serverMode && !pack.isCustom) {
    const res = await fetch('api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId: pack.id }),
    });
    if (!res.ok) {
      showToast('Failed to start game session. Please refresh.');
      return;
    }
    const data = await res.json();
    state.sessionId = data.sessionId;
    state.rounds = data.rounds;
  } else {
    state.rounds = pickRounds(pack, forceRandom);
  }

  el('revealOverlay').classList.add('hidden');
  el('summaryOverlay').classList.add('hidden');
  renderPackButtons();
  loadRound();
}

function roundStartCenter(round) {
  return round.spawnCenter || round.center;
}

function loadRound() {
  const round = state.rounds[state.roundIndex];
  const pack = state.currentPack;
  state.hintsRevealed = 0;
  state.guessLngLat = null;
  state.roundSubmitted = false;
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
  renderLegend(el('legendCard'), round, pack, state.theme);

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

  const blindStyle = buildBlindStyle(round, pack, {
    baseStyle: state.baseStyle,
    theme: state.theme,
    is3D: state.is3D,
    starletEndpoints: state.config.starletEndpoints,
  });

  const startCenter = roundStartCenter(round);
  if (!state.blindMap) {
    state.blindMap = new maplibregl.Map({
      container: 'blindMap',
      style: blindStyle,
      center: startCenter,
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
      center: startCenter,
      zoom: round.zoom,
      pitch: state.is3D ? round.pitch || 0 : 0,
      bearing: round.bearing || 0,
    });
  }
}

async function revealHint() {
  const round = state.rounds[state.roundIndex];
  if (state.roundSubmitted || state.hintsRevealed >= getHintCount(round)) return;

  let text = '';
  let searchZone = null;

  if (state.serverMode && !state.currentPack.isCustom) {
    const btn = el('hintBtn');
    btn.disabled = true;
    const res = await fetch('api/hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        roundIndex: state.roundIndex,
      }),
    });
    if (!res.ok) {
      updateHintButtonLabel(round);
      return;
    }
    const data = await res.json();
    text = data.text;
    searchZone = data.searchZone || null;
  } else {
    text = round.hints[state.hintsRevealed];
    if (state.hintsRevealed === 1) {
      searchZone = buildSearchCircleGeoJSON(
        round.center,
        state.currentPack.searchRadiusKm || 200,
        round.id
      ).geojson;
    }
  }

  const div = document.createElement('div');
  div.className = 'hint-item';
  div.textContent = text;
  el('hintsList').appendChild(div);
  state.hintsRevealed++;
  updateMaxPtsPill();

  if (searchZone) {
    drawSearchZoneGeoJSON(searchZone);
    showToast('Search zone highlighted on your guess map!');
  }

  updateHintButtonLabel(round);
}

async function submitGuess() {
  if (!state.guessLngLat || state.roundSubmitted || state.results.length > state.roundIndex) return;
  state.roundSubmitted = true;
  const guessCoords = [state.guessLngLat.lng, state.guessLngLat.lat];
  state.guessLngLat = null;
  el('submitGuessBtn').disabled = true;

  const round = state.rounds[state.roundIndex];
  const pack = state.currentPack;
  let revealed;

  if (state.serverMode && !pack.isCustom) {
    const res = await fetch('api/guess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: state.sessionId,
        roundIndex: state.roundIndex,
        guessCoords,
      }),
    });
    if (!res.ok) {
      showToast('Could not submit guess — please start a new round.');
      return;
    }
    revealed = await res.json();
  } else {
    const distKm = haversineKm(guessCoords, round.center);
    const pts = computeScore(distKm, pack.scoreHalfDistanceKm, state.hintsRevealed);
    revealed = {
      name: round.name,
      country: round.country,
      center: round.center,
      distKm,
      pts,
      fact: round.fact,
      starletCode: round.starletCode || '',
      author: round.author || '',
    };
  }

  const emoji = scoreEmoji(revealed.pts);
  state.totalScore += revealed.pts;
  el('hudScore').textContent = state.totalScore.toLocaleString();

  state.results.push({
    round: { ...round, ...revealed },
    guessCoords,
    distKm: revealed.distKm,
    pts: revealed.pts,
    emoji,
    hintsUsed: state.hintsRevealed,
  });

  renderRoundPips();
  showReveal(revealed, guessCoords, emoji);
}

function revealMoodText(pts) {
  if (pts >= 4500) return 'BULLSEYE! SHARP EYE';
  if (pts >= 3500) return 'GREAT SPOT!';
  if (pts >= 2000) return 'CLOSE ENOUGH!';
  return 'NICE TRY!';
}

function showReveal(revealed, guessCoords, emoji) {
  el('revealRoundLabel').textContent = `ROUND ${state.roundIndex + 1} · ${revealMoodText(revealed.pts)}`;
  el('revealLocationName').textContent = revealed.name;
  el('revealCountry').textContent = revealed.country;
  const authorEl = el('revealAuthor');
  const authorName = revealed.author || state.currentPack.author;
  if (authorName) {
    authorEl.textContent = `Contributed by ${authorName}`;
    authorEl.classList.remove('hidden');
  } else {
    authorEl.classList.add('hidden');
  }
  el('revealEmoji').textContent = emoji;
  el('revealPoints').textContent = `+${revealed.pts.toLocaleString()}`;
  el('revealDistance').textContent = `${formatDistance(revealed.distKm)} away`;
  el('revealFact').textContent = revealed.fact;
  el('revealCode').textContent = revealed.starletCode || '';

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
    center: revealed.center,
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
          coordinates: [guessCoords, revealed.center],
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
    new maplibregl.Marker({ element: createPinElement('#059669', revealed.name) })
      .setLngLat(revealed.center)
      .addTo(state.revealMap);

    const bounds = new maplibregl.LngLatBounds();
    bounds.extend(guessCoords);
    bounds.extend(revealed.center);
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
  const maxTotal = state.rounds.length * MAX_SCORE_PER_ROUND;
  const emojis = state.results.map((r) => r.emoji).join('');
  const totalHints = state.results.reduce((acc, r) => acc + r.hintsUsed, 0);
  const hintLabel = totalHints === 0 ? 'no hints' : `${totalHints} hint${totalHints > 1 ? 's' : ''}`;
  const playUrl = pack.isCustom ? window.location.href : 'https://starmap.cs.ucr.edu/starquest/';
  return [
    `🛰️ StarQuest ${pack.name} — ${state.totalScore.toLocaleString()} / ${maxTotal.toLocaleString()}`,
    `${emojis} (${hintLabel})`,
    `Can you recognize places from colorful vector-tile geometry with zero labels?`,
    `Play: ${playUrl}`,
  ].join('\n');
}

function showSummary() {
  state.guessLngLat = null;
  el('submitGuessBtn').disabled = true;
  const pack = state.currentPack;
  const maxTotal = state.rounds.length * MAX_SCORE_PER_ROUND;
  el('summaryPackName').textContent = `${pack.name.toUpperCase()} COMPLETE`;
  el('summaryTotalScore').textContent = state.totalScore.toLocaleString();
  document.querySelector('.summary-max').textContent = `/ ${maxTotal.toLocaleString()}`;
  el('summaryRank').textContent = rankForScore(state.totalScore, maxTotal);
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
    if (state.roundSubmitted) return;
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
  const style = buildBlindStyle(round, state.currentPack, {
    baseStyle: state.baseStyle,
    theme: state.theme,
    is3D: state.is3D,
    starletEndpoints: state.config.starletEndpoints,
  });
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
  state.blindMap.setStyle(
    buildBlindStyle(round, state.currentPack, {
      baseStyle: state.baseStyle,
      theme: state.theme,
      is3D: state.is3D,
      starletEndpoints: state.config.starletEndpoints,
    })
  );
  renderLegend(el('legendCard'), round, state.currentPack, state.theme);
}

function recenterBlindMap() {
  if (!state.blindMap) return;
  const round = state.rounds[state.roundIndex];
  state.blindMap.flyTo({
    center: roundStartCenter(round),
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

async function loadConfig() {
  try {
    const res = await fetch('api/packs');
    if (res.ok) {
      state.serverMode = true;
      return await res.json();
    }
  } catch {
    // Fall back to static local challenges.json when running without Flask backend
  }
  state.serverMode = false;
  const fallback = await fetch('challenges.json');
  return await fallback.json();
}

async function bootstrap() {
  try {
    initRTLPlugin();

    const [cfg, styleRes] = await Promise.all([
      loadConfig(),
      fetch(BLIND_BASE_STYLE_URL),
    ]);
    state.config = cfg;
    state.baseStyle = await styleRes.json();

    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const encodedPack = hashParams.get('pack');
    if (encodedPack) {
      state.customPack = decodeCustomPack(encodedPack);
    }

    el('toggle3DBtn').classList.toggle('active', state.is3D);

    await startPack(state.customPack ? state.customPack.id : 'global', true);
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
      const revealOpen = !el('revealOverlay').classList.contains('hidden');
      const summaryOpen = !el('summaryOverlay').classList.contains('hidden');
      const aboutOpen = !el('aboutOverlay').classList.contains('hidden');

      if (e.code === 'Space') {
        if (e.repeat) return;
        if (summaryOpen || aboutOpen) return;
        if (revealOpen) {
          e.preventDefault();
          advanceRound();
        } else if (state.guessLngLat && !state.roundSubmitted) {
          e.preventDefault();
          submitGuess();
        }
      } else if (e.key === 'Escape') {
        el('aboutOverlay').classList.add('hidden');
      } else if (revealOpen || summaryOpen || aboutOpen) {
        return;
      } else if (e.key === 'r' || e.key === 'R') {
        recenterBlindMap();
      } else if (e.key === '3') {
        toggle3D();
      } else if (e.key === 't' || e.key === 'T') {
        toggleTheme();
      } else if (e.key === 'h' || e.key === 'H') {
        revealHint();
      }
    });
  } catch (err) {
    console.error(err);
    el('cluePrimary').textContent =
      'Failed to load map styles or challenge packs. Please refresh.';
  }
}

bootstrap();
