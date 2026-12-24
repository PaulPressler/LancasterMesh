import { addMeasuredLayer, addRepeaterGroups, createMap, observationTime, readJSON } from './maps.js';

const config = JSON.parse(document.querySelector('#map-config').textContent);
const themeToggle = document.querySelector('[data-theme-toggle]');
const menuToggle = document.querySelector('[data-menu-toggle]');
const nav = document.querySelector('#main-nav');

function updateThemeButton() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  themeToggle.setAttribute('aria-label', `Switch to ${next} theme`);
  themeToggle.title = `Switch to ${next} theme`;
}

themeToggle.hidden = false;
updateThemeButton();
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('lancaster-theme', next); } catch { /* The current page still applies the theme. */ }
  updateThemeButton();
  document.dispatchEvent(new Event('lancaster-themechange'));
});

function setMenu(open) {
  nav.classList.toggle('is-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}

document.querySelector('.site-header').classList.add('has-menu');
menuToggle.hidden = false;
menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
document.querySelector('.site-header').addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
});

const coverageViews = document.querySelector('[data-coverage-views]');
const tabList = coverageViews.querySelector('[role="tablist"]');
const tabs = [...tabList.querySelectorAll('[role="tab"]')];

function selectCoverageTab(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    panel.hidden = !active;
    if (active) {
      const embed = panel.querySelector('template[data-map-embed]');
      if (embed) embed.replaceWith(embed.content.cloneNode(true));
    }
  }
  coverageViews.dispatchEvent(new Event('coverageviewchange'));
}

tabList.hidden = false;
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectCoverageTab(tab));
  tab.addEventListener('keydown', event => {
    const next = { ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    tabs[next].focus();
    selectCoverageTab(tabs[next]);
  });
});

const mapData = Promise.all([config.boundary, config.basemap].map(url => readJSON(url).catch(() => null)))
  .then(([boundary, basemap]) => ({ boundary, basemap }));

function renderSnapshot(snapshot) {
  const date = Date.parse(snapshot?.fetchedAt);
  if (snapshot?.schemaVersion !== 1 || !Number.isFinite(date) || !Number.isInteger(snapshot.metrics?.known)
      || snapshot.metrics.known < 0 || !Array.isArray(snapshot.cells) || !Number.isFinite(snapshot.activeHours)
      || !Number.isFinite(snapshot.gridDegrees)) return false;

  const stale = Date.now() - date > config.freshnessHours * 3_600_000;
  const state = document.querySelector('#snapshot-state');
  state.dataset.state = stale ? 'stale' : 'ready';
  state.textContent = stale ? 'Cached data · refresh needed' : 'OKI Mesh CoreScope · saved snapshot';
  document.querySelector('#known-repeaters').textContent = snapshot.metrics.known;
  document.querySelector('#recent-repeaters').textContent = snapshot.metrics.recentlySeen ?? '—';
  document.querySelector('#recent-definition').textContent = `Seen in the ${snapshot.activeHours} hours before the snapshot`;
  document.querySelector('[data-core-known]').textContent = snapshot.metrics.known;
  document.querySelector('[data-core-recent]').textContent = snapshot.metrics.recentlySeen ?? '—';
  document.querySelector('[data-core-window]').textContent = `Seen in the ${snapshot.activeHours} hours before the snapshot`;
  for (const [id, value] of [['#snapshot-date', snapshot.fetchedAt], ['#latest-observation', snapshot.metrics.latestSeen]]) {
    if (!Number.isFinite(Date.parse(value))) continue;
    const time = document.querySelector(id);
    time.dateTime = value;
    time.textContent = observationTime.format(Date.parse(value));
  }
  document.querySelector('#progress-known-repeaters').textContent = snapshot.metrics.known;
  document.querySelector('#progress-recent-repeaters').textContent = snapshot.metrics.recentlySeen ?? '—';
  document.querySelector('#progress-recent-label').textContent = `Observed in the ${snapshot.activeHours} hours before the snapshot`;
  const progressDate = document.querySelector('#progress-snapshot-date');
  progressDate.dateTime = snapshot.fetchedAt;
  progressDate.textContent = observationTime.format(date);
  document.querySelectorAll('#community-progress [data-progress-snapshot]').forEach(item => { item.hidden = false; });
  return true;
}

const snapshotLoad = readJSON(config.snapshot).then(snapshot => renderSnapshot(snapshot) ? snapshot : null).catch(() => null);

if (globalThis.L) {
  const measuredLoad = config.measured ? readJSON(config.measured).catch(() => null) : Promise.resolve(null);
  mapData.then(data => {
    const node = document.querySelector('#coverage-map');
    const loading = document.querySelector('#map-loading');
    if (!data.boundary && !data.basemap) {
      loading.textContent = 'The local map could not load. Use the OKI Mesh measured coverage link to view coverage on MeshMapper.';
      return;
    }
    loading.remove();
    const { map, reset, zoomToLancaster } = createMap(node, config, data);
    let needsInitialFit = !node.offsetWidth;
    coverageViews.addEventListener('coverageviewchange', () => {
      if (!node.offsetWidth) return;
      map.invalidateSize({ pan: false });
      if (needsInitialFit) reset();
      needsInitialFit = false;
    });
    const controls = document.querySelector('.map-controls');
    const zoomIn = controls.querySelector('[data-map="in"]');
    const zoomOut = controls.querySelector('[data-map="out"]');
    controls.hidden = false;
    zoomIn.addEventListener('click', () => map.zoomIn());
    zoomOut.addEventListener('click', () => map.zoomOut());
    controls.querySelector('[data-map="lancaster"]').addEventListener('click', zoomToLancaster);
    const updateZoom = () => {
      zoomIn.disabled = map.getZoom() >= map.getMaxZoom();
      zoomOut.disabled = map.getZoom() <= map.getMinZoom();
    };
    map.on('zoomend', updateZoom);
    updateZoom();
    measuredLoad.then(measured => {
      if (!measured) return;
      addMeasuredLayer(map, measured);
      document.querySelector('#measured-legend').hidden = false;
      document.querySelector('#coverage-note').textContent = 'The circle marks the area used for the repeater count. The measured layer shows on-the-air tests.';
    });
    snapshotLoad.then(snapshot => { if (snapshot) addRepeaterGroups(map, snapshot); });
  });
}

const form = document.querySelector('#contact-form');
const interest = document.querySelector('#contact-interest');
const dialog = document.querySelector('#location-dialog');
const pickLocation = document.querySelector('#pick-location');
const removeLocation = document.querySelector('#clear-location');
const locationOutput = document.querySelector('#location-output');
const pickerFeedback = document.querySelector('#picker-feedback');
const confirmPin = document.querySelector('#confirm-pin');
const formResult = document.querySelector('#form-result');
let picker;
let proposedPin;
let selectedPin;
let pickerMarker;

function coordinates(point) {
  return `${Math.abs(point.lat).toFixed(4)}° ${point.lat < 0 ? 'S' : 'N'}, ${Math.abs(point.lng).toFixed(4)}° ${point.lng < 0 ? 'W' : 'E'}`;
}

function updateProposedPin(point) {
  proposedPin = point;
  pickerMarker?.remove();
  pickerMarker = point ? L.circleMarker(point, { radius: 8, color: '#18251c', weight: 2,
    fillColor: '#e2f7a8', fillOpacity: 1, interactive: false }).addTo(picker.map) : null;
  confirmPin.disabled = !point;
  pickerFeedback.textContent = point ? `Proposed pin: ${coordinates(point)}` : 'Choose a spot to place a pin.';
}

function updateSelectedPin(point) {
  selectedPin = point;
  removeLocation.hidden = !point;
  pickLocation.querySelector('span').textContent = point ? 'Change map pin' : 'Add a map pin';
  locationOutput.textContent = point ? coordinates(point) : '';
}

form.addEventListener('submit', event => {
  event.preventDefault();
  form.reset();
  updateSelectedPin(null);
  if (picker) {
    updateProposedPin(null);
    picker.reset();
  }
  formResult.textContent = 'Demo complete. Your entries and map pin were cleared.';
});
form.addEventListener('input', () => { formResult.textContent = ''; });
form.querySelector('fieldset').disabled = false;
document.querySelectorAll('[data-interest]').forEach(link => {
  link.addEventListener('click', () => { interest.value = link.dataset.interest; });
});

if (globalThis.L) {
  pickLocation.addEventListener('click', async () => {
    const data = await mapData;
    if (dialog.open) return;
    dialog.showModal();
    if (!picker) {
      const element = document.querySelector('#location-map');
      picker = createMap(element, config, data, { picker: true });
      const crosshair = document.createElement('span');
      crosshair.className = 'picker-crosshair';
      crosshair.setAttribute('aria-hidden', 'true');
      element.append(crosshair);
      picker.map.on('click', event => updateProposedPin(event.latlng));
    }
    picker.map.invalidateSize();
    if (selectedPin) picker.map.panTo(selectedPin, { animate: false });
    else picker.reset();
    updateProposedPin(selectedPin);
  });
  document.querySelector('#close-location').addEventListener('click', () => dialog.close());
  document.querySelector('#use-map-center').addEventListener('click', () => updateProposedPin(picker.map.getCenter()));
  confirmPin.addEventListener('click', () => {
    updateSelectedPin(proposedPin);
    formResult.textContent = '';
    dialog.close();
  });
  removeLocation.addEventListener('click', () => {
    updateSelectedPin(null);
    updateProposedPin(null);
    pickLocation.focus();
  });
  dialog.addEventListener('close', () => updateProposedPin(null));
} else {
  pickLocation.disabled = true;
  locationOutput.textContent = 'Map picker unavailable';
}
