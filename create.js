import {
  BLIND_BASE_STYLE_URL,
  GUESS_MAP_STYLE_URL,
  GITHUB_REPO_URL,
  initRTLPlugin,
  buildSearchCircleGeoJSON,
  createPinElement,
  buildBlindStyle,
  renderLegend,
  encodeCustomPack,
} from './map-style.js?v=20261227';

const MAX_ROUNDS = 5;

function makeEmptyRound(index) {
  return {
    id: `custom-${Date.now().toString(36)}-${index}`,
    name: '',
    country: '',
    center: [2.1649, 41.3917],
    zoom: 13.8,
    minZoom: 11.2,
    pitch: 30,
    bearing: 0,
    clue: '',
    hints: ['', ''],
    fact: '',
  };
}

const state = {
  baseStyle: null,
  packName: 'Custom Explorer Pack',
  author: '',
  rounds: [
    {
      id: 'sample-rotterdam',
      name: 'Erasmus Bridge & Kop van Zuid, Rotterdam',
      country: 'Netherlands',
      center: [4.4872, 51.9089],
      zoom: 13.7,
      minZoom: 11.2,
      pitch: 30,
      bearing: 0,
      clue: 'Modern glass towers perched on dockland piers along a wide shipping river crossed by a grand angled bridge.',
      hints: [
        'Northwestern Europe: Major port city at the mouth of the Rhine-Meuse delta.',
        'South Holland — look south of The Hague along the Nieuwe Maas.',
      ],
      fact: 'Rebuilt after WWII with bold modern architecture, Rotterdam blends historic harbor basins with high-rise waterfront blocks.',
    },
  ],
  activeIndex: 0,
  is3D: true,
  theme: 'light',
  previewMode: false,
  studioMap: null,
  miniMap: null,
  targetMarker: null,
};

const el = (id) => document.getElementById(id);

let toastTimer = null;
function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

function slugify(str) {
  return (
    String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || `spot-${Date.now().toString(36)}`
  );
}

function currentRound() {
  return state.rounds[state.activeIndex];
}

function syncRoundFromInputs() {
  const r = currentRound();
  state.packName = el('packNameInput').value;
  state.author = el('authorInput').value;
  r.name = el('locNameInput').value;
  r.country = el('countryInput').value;
  r.clue = el('clueInput').value;
  r.hints = [el('hint1Input').value, el('hint2Input').value];
  r.fact = el('factInput').value;
}

function populateInputsFromRound() {
  const r = currentRound();
  el('packNameInput').value = state.packName;
  el('authorInput').value = state.author;
  el('locNameInput').value = r.name;
  el('countryInput').value = r.country;
  el('clueInput').value = r.clue;
  el('hint1Input').value = r.hints?.[0] || '';
  el('hint2Input').value = r.hints?.[1] || '';
  el('factInput').value = r.fact || '';

  el('studioRoundBadge').textContent = `✏️ ROUND ${state.activeIndex + 1} OF ${state.rounds.length}`;
  el('removeRoundBtn').classList.toggle('hidden', state.rounds.length <= 1);
  updateCameraReadout();
}

function updateCameraReadout() {
  const r = currentRound();
  el('cameraReadout').textContent = `${r.center[1].toFixed(3)}, ${r.center[0].toFixed(3)} · z${r.zoom.toFixed(1)}`;
}

function renderRoundTabs() {
  const wrap = el('roundTabs');
  wrap.innerHTML = '';
  state.rounds.forEach((r, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `round-tab-btn${idx === state.activeIndex ? ' active' : ''}`;
    btn.textContent = `${idx + 1}`;
    btn.title = r.name || `Round ${idx + 1}`;
    btn.addEventListener('click', () => selectRound(idx));
    wrap.appendChild(btn);
  });
  el('addRoundBtn').disabled = state.rounds.length >= MAX_ROUNDS;
}

function selectRound(idx) {
  syncRoundFromInputs();
  state.activeIndex = idx;
  renderRoundTabs();
  populateInputsFromRound();
  const r = currentRound();
  if (state.studioMap) {
    state.studioMap.jumpTo({
      center: r.center,
      zoom: r.zoom,
      pitch: state.is3D ? r.pitch : 0,
      bearing: r.bearing,
    });
  }
  updateMiniPreview();
}

function addRound() {
  if (state.rounds.length >= MAX_ROUNDS) return;
  syncRoundFromInputs();
  const prev = currentRound();
  const next = makeEmptyRound(state.rounds.length + 1);
  // Start slightly offset or near previous camera so user can search or pan right away
  next.center = [...prev.center];
  next.zoom = prev.zoom;
  next.minZoom = prev.minZoom;
  state.rounds.push(next);
  selectRound(state.rounds.length - 1);
  el('searchInput').focus();
  showToast(`Added Round ${state.rounds.length}. Search or pan to a new spot!`);
}

function removeCurrentRound() {
  if (state.rounds.length <= 1) return;
  state.rounds.splice(state.activeIndex, 1);
  state.activeIndex = Math.max(0, state.activeIndex - 1);
  renderRoundTabs();
  populateInputsFromRound();
  const r = currentRound();
  if (state.studioMap) {
    state.studioMap.jumpTo({
      center: r.center,
      zoom: r.zoom,
      pitch: state.is3D ? r.pitch : 0,
      bearing: r.bearing,
    });
  }
  updateMiniPreview();
}

function updateMiniPreview() {
  if (!state.miniMap) return;
  const r = currentRound();

  if (state.targetMarker) {
    state.targetMarker.setLngLat(r.center);
  } else {
    state.targetMarker = new maplibregl.Marker({
      element: createPinElement('#059669', r.name || 'Target'),
    })
      .setLngLat(r.center)
      .addTo(state.miniMap);
  }

  const { geojson } = buildSearchCircleGeoJSON(r.center, 220, r.id);
  const draw = () => {
    const src = state.miniMap.getSource('preview-zone');
    if (src) {
      src.setData(geojson);
    } else {
      state.miniMap.addSource('preview-zone', { type: 'geojson', data: geojson });
      state.miniMap.addLayer({
        id: 'preview-zone-fill',
        type: 'fill',
        source: 'preview-zone',
        paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.16 },
      });
      state.miniMap.addLayer({
        id: 'preview-zone-line',
        type: 'line',
        source: 'preview-zone',
        paint: { 'line-color': '#d97706', 'line-width': 2, 'line-dasharray': [3, 2] },
      });
    }
    const bounds = new maplibregl.LngLatBounds();
    geojson.geometry.coordinates[0].forEach((pt) => bounds.extend(pt));
    state.miniMap.fitBounds(bounds, { padding: 26, duration: 350 });
  };

  if (state.miniMap.isStyleLoaded()) draw();
  else state.miniMap.once('load', draw);
}

function togglePreviewMode() {
  syncRoundFromInputs();
  state.previewMode = !state.previewMode;
  const btn = el('previewToggleBtn');
  btn.classList.toggle('active', state.previewMode);
  btn.textContent = state.previewMode ? 'Exit Preview' : 'Test View';

  el('studioPanel').classList.toggle('hidden', state.previewMode);
  el('studioReticle').classList.toggle('hidden', state.previewMode);
  el('previewClueCard').classList.toggle('hidden', !state.previewMode);

  const r = currentRound();
  if (state.previewMode) {
    el('previewBadge').textContent = `🧭 ROUND ${state.activeIndex + 1} PREVIEW`;
    el('previewClueText').textContent = r.clue.trim() || '(No main clue written yet)';
    const hintsWrap = el('previewHintsList');
    hintsWrap.innerHTML = '';
    (r.hints || [])
      .map((h) => h.trim())
      .filter(Boolean)
      .forEach((h) => {
        const div = document.createElement('div');
        div.className = 'hint-item';
        div.textContent = h;
        hintsWrap.appendChild(div);
      });
    state.studioMap.setMinZoom(r.minZoom);
  } else {
    state.studioMap.setMinZoom(2);
  }
}

async function handleSearch(e) {
  e.preventDefault();
  const q = el('searchInput').value.trim();
  if (!q) return;
  const btn = el('searchBtn');
  btn.disabled = true;
  btn.textContent = '…';
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(q)}`
    );
    const results = await res.json();
    if (!results.length) {
      showToast('Place not found — try a city or landmark name.');
      return;
    }
    const hit = results[0];
    const lng = parseFloat(hit.lon);
    const lat = parseFloat(hit.lat);
    const addr = hit.address || {};
    const cityGuess =
      addr.city || addr.town || addr.village || addr.municipality || hit.name || q;
    const countryGuess = addr.country || '';

    const r = currentRound();
    r.center = [lng, lat];
    r.zoom = 13.7;
    r.minZoom = 11.1;
    if (!r.name.trim()) r.name = cityGuess;
    if (!r.country.trim()) r.country = countryGuess;
    r.id = slugify(`${cityGuess}-${countryGuess}`);

    populateInputsFromRound();
    renderRoundTabs();
    state.studioMap.flyTo({
      center: r.center,
      zoom: r.zoom,
      pitch: state.is3D ? 30 : 0,
      bearing: 0,
      duration: 750,
    });
    updateMiniPreview();
  } catch {
    showToast('Search failed — you can also pan or click the minimap.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Find';
  }
}

function validateAndBuildPack() {
  syncRoundFromInputs();
  const cleanRounds = [];
  for (let i = 0; i < state.rounds.length; i++) {
    const r = state.rounds[i];
    const name = r.name.trim();
    const country = r.country.trim();
    const clue = r.clue.trim();
    if (!name || !country || !clue) {
      selectRound(i);
      showToast(`Round ${i + 1} needs Location Name, Country, and Main Clue.`);
      return null;
    }
    const hints = (r.hints || []).map((h) => h.trim()).filter(Boolean).slice(0, 2);
    const id = slugify(name);
    cleanRounds.push({
      id: cleanRounds.some((x) => x.id === id) ? `${id}-${i + 1}` : id,
      name,
      country,
      center: [Number(r.center[0].toFixed(4)), Number(r.center[1].toFixed(4))],
      zoom: Number(r.zoom.toFixed(2)),
      minZoom: Number(Math.max(2, Math.min(r.zoom - 1.5, r.minZoom)).toFixed(2)),
      pitch: Math.round(r.pitch),
      bearing: Math.round(r.bearing),
      clue,
      hints,
      fact: r.fact.trim() || `Explore the urban geometry and terrain of ${name}.`,
      ...(state.author.trim() ? { author: state.author.trim() } : {}),
      starletCode: `starlet.render(bbox=[${(r.center[0] - 0.03).toFixed(2)}, ${(r.center[1] - 0.03).toFixed(2)}, ${(r.center[0] + 0.03).toFixed(2)}, ${(r.center[1] + 0.03).toFixed(2)}], z=${Math.round(r.zoom)})`,
    });
  }
  return {
    name: state.packName.trim() || 'Custom Explorer Pack',
    author: state.author.trim(),
    rounds: cleanRounds,
  };
}

function buildShareUrl(pack) {
  const encoded = encodeCustomPack(pack);
  const baseUrl = new URL('index.html', window.location.href).href;
  return `${baseUrl}#pack=${encoded}`;
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    showToast('Could not copy automatically.');
  }
}

async function handleCopyLink() {
  const pack = validateAndBuildPack();
  if (!pack) return;
  const url = buildShareUrl(pack);
  await copyText(url, `Copied ${pack.rounds.length}-round playable link!`);
}

function handlePlayPack() {
  const pack = validateAndBuildPack();
  if (!pack) return;
  window.location.href = buildShareUrl(pack);
}

async function handleCopyJson() {
  const pack = validateAndBuildPack();
  if (!pack) return;
  const jsonText = JSON.stringify(pack.rounds, null, 2);
  await copyText(jsonText, 'Copied challenges.json rounds!');
}

async function handleSubmitGithub() {
  const pack = validateAndBuildPack();
  if (!pack) return;
  const jsonText = JSON.stringify(pack.rounds, null, 2);
  const shareUrl = buildShareUrl(pack);
  await copyText(jsonText, 'JSON copied! Opening GitHub submission...');

  const names = pack.rounds.map((r) => r.name).join(', ');
  const title = `Add location(s): ${names}`.slice(0, 100);
  const body = [
    `### New StarQuest Location Submission`,
    pack.author ? `**Contributor:** ${pack.author}` : `**Contributor:** (anonymous)`,
    `**Playable Preview:** ${shareUrl}`,
    ``,
    `### \`challenges.json\` Entry`,
    '```json',
    jsonText,
    '```',
  ].join('\n');

  const issueUrl = `${GITHUB_REPO_URL}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  window.open(issueUrl, '_blank', 'noopener');
}

function applyStudioStyle() {
  if (!state.studioMap) return;
  const r = currentRound();
  const worldPack = { mode: 'world' };
  const style = buildBlindStyle(r, worldPack, {
    baseStyle: state.baseStyle,
    theme: state.theme,
    is3D: state.is3D,
  });
  state.studioMap.setStyle(style);
  renderLegend(el('legendCard'), r, worldPack, state.theme);
}

async function bootstrap() {
  initRTLPlugin();
  const styleRes = await fetch(BLIND_BASE_STYLE_URL);
  state.baseStyle = await styleRes.json();

  renderRoundTabs();
  populateInputsFromRound();
  const r0 = currentRound();
  const worldPack = { mode: 'world' };
  renderLegend(el('legendCard'), r0, worldPack, state.theme);

  state.studioMap = new maplibregl.Map({
    container: 'studioMap',
    style: buildBlindStyle(r0, worldPack, {
      baseStyle: state.baseStyle,
      theme: state.theme,
      is3D: state.is3D,
    }),
    center: r0.center,
    zoom: r0.zoom,
    minZoom: 2,
    maxZoom: 18,
    pitch: state.is3D ? r0.pitch : 0,
    bearing: r0.bearing,
    attributionControl: false,
  });

  state.studioMap.addControl(
    new maplibregl.NavigationControl({ showCompass: true, showZoom: false }),
    'top-right'
  );

  let miniTimer = null;
  state.studioMap.on('moveend', () => {
    if (state.previewMode) return;
    const c = state.studioMap.getCenter();
    const z = state.studioMap.getZoom();
    const r = currentRound();
    r.center = [c.lng, c.lat];
    r.zoom = z;
    r.minZoom = Math.max(2, Number((z - 2.5).toFixed(2)));
    r.pitch = state.studioMap.getPitch();
    r.bearing = state.studioMap.getBearing();
    updateCameraReadout();
    clearTimeout(miniTimer);
    miniTimer = setTimeout(updateMiniPreview, 180);
  });

  state.miniMap = new maplibregl.Map({
    container: 'miniMap',
    style: GUESS_MAP_STYLE_URL,
    center: r0.center,
    zoom: 5,
    attributionControl: false,
  });

  state.miniMap.on('load', updateMiniPreview);
  state.miniMap.on('click', (e) => {
    const r = currentRound();
    r.center = [e.lngLat.lng, e.lngLat.lat];
    state.studioMap.flyTo({ center: r.center, duration: 500 });
    updateCameraReadout();
    updateMiniPreview();
  });

  const ro = new ResizeObserver(() => {
    if (state.miniMap) state.miniMap.resize();
  });
  ro.observe(el('guessMapContainer'));

  el('searchForm').addEventListener('submit', handleSearch);
  el('addRoundBtn').addEventListener('click', addRound);
  el('removeRoundBtn').addEventListener('click', removeCurrentRound);
  el('previewToggleBtn').addEventListener('click', togglePreviewMode);
  el('copyLinkBtn').addEventListener('click', handleCopyLink);
  el('playPackBtn').addEventListener('click', handlePlayPack);
  el('submitGithubBtn').addEventListener('click', handleSubmitGithub);
  el('copyJsonBtn').addEventListener('click', handleCopyJson);
  el('expandMapBtn').addEventListener('click', () => el('guessDock').classList.toggle('expanded'));

  el('toggle3DBtn').addEventListener('click', () => {
    state.is3D = !state.is3D;
    el('toggle3DBtn').classList.toggle('active', state.is3D);
    applyStudioStyle();
    state.studioMap.easeTo({ pitch: state.is3D ? 30 : 0, duration: 400 });
  });

  el('toggleThemeBtn').addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme === 'dark' ? 'dark' : '');
    const btn = el('toggleThemeBtn');
    btn.textContent = state.theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    btn.classList.toggle('active', state.theme === 'dark');
    applyStudioStyle();
  });

  ['locNameInput', 'countryInput'].forEach((id) => {
    el(id).addEventListener('input', () => {
      syncRoundFromInputs();
      renderRoundTabs();
    });
  });
}

bootstrap();
