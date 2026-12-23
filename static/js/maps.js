const attribution = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>';

export async function readJSON(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (url.endsWith('.gz')) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const file = new Response(bytes);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      return new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }
    return file.json();
  }
  return response.json();
}

function basemapStyle(feature) {
  const light = document.documentElement.dataset.theme === 'light';
  const kind = feature.properties.kind;
  if (kind.startsWith('landcover')) return { stroke: false, fillColor: light ? '#87a373' : '#33533d', fillOpacity: .22 };
  if (kind.startsWith('landuse')) return { stroke: false, fillColor: light ? '#b3a77d' : '#9e9c6c', fillOpacity: .17 };
  if (kind.startsWith('water-')) return { stroke: false, fillColor: light ? '#7ab4c2' : '#476d74', fillOpacity: .78 };
  if (kind.startsWith('waterway-')) return { color: light ? '#5295a8' : '#5e9297', weight: kind.endsWith('-river') ? 1.2 : .65, opacity: .6 };
  const major = /(?:primary|trunk|motorway)$/.test(kind);
  return { color: light ? '#807654' : '#afaa83', weight: major ? 1.5 : .8, opacity: major ? .62 : .45 };
}

function townMarker(town, index) {
  const dot = document.createElement('i');
  dot.setAttribute('aria-hidden', 'true');
  const title = document.createElement('span');
  title.textContent = town.name;
  const label = document.createElement('div');
  label.append(dot, title);
  return L.marker([town.lat, town.lon], {
    interactive: false,
    keyboard: false,
    zIndexOffset: town.major ? -200 : -240 - index,
    icon: L.divIcon({ html: label, className: `town-label${town.major ? ' is-major' : ''}${town.labelBelow ? ' is-below' : ''}`,
      iconSize: [1, 1], iconAnchor: [0, 0] }),
  });
}

export function createMap(element, config, data, { picker = false } = {}) {
  const fullBounds = L.latLngBounds(config.terrainBounds);
  const map = L.map(element, {
    minZoom: 8, maxZoom: 13, zoomSnap: .5, zoomDelta: .5, zoomControl: picker,
    scrollWheelZoom: false, maxBounds: fullBounds, maxBoundsViscosity: 1,
  });
  map.attributionControl.setPrefix(false).addAttribution(attribution);
  L.imageOverlay(config.terrain, fullBounds, { className: 'terrain-image', alt: '' }).addTo(map);
  const cartography = data.basemap ? L.geoJSON(data.basemap, { style: basemapStyle,
    interactive: false, renderer: L.canvas({ padding: .2 }) }).addTo(map) : null;
  const boundary = data.boundary ? L.geoJSON(data.boundary, { interactive: false }).addTo(map) : null;
  function updateTheme() {
    const light = document.documentElement.dataset.theme === 'light';
    cartography?.setStyle(basemapStyle);
    boundary?.setStyle({ color: light ? '#3d673a' : '#d8f08e', weight: 2, dashArray: '6 6', opacity: .9,
      fillColor: light ? '#789658' : '#bdd773', fillOpacity: .085 });
  }
  document.addEventListener('lancaster-themechange', updateTheme);
  updateTheme();

  const focusBounds = boundary?.getBounds().isValid() ? boundary.getBounds() : fullBounds;
  function reset() {
    map.setMinZoom(8);
    map.setMinZoom(map.getBoundsZoom(fullBounds, true));
    map.fitBounds(focusBounds, { padding: [picker ? 20 : 24, 28], animate: false });
  }
  reset();
  const towns = L.layerGroup();
  const detailTowns = L.layerGroup();
  config.towns.forEach((town, index) => {
    const marker = townMarker(town, index);
    if (town.major) marker.addTo(map);
    else marker.addTo(town.detailOnly ? detailTowns : towns);
  });
  function townDensity() {
    const threshold = map.getSize().x < 495 ? 10.5 : 9.5;
    for (const [layer, minimum] of [[towns, threshold], [detailTowns, threshold + .5]]) {
      if (map.getZoom() >= minimum) layer.addTo(map);
      else layer.remove();
    }
  }
  map.on('zoomend resize', townDensity);
  townDensity();
  if (!picker) L.control.scale({ metric: false, position: 'bottomleft' }).addTo(map);
  return { map, reset };
}

export function addMeasuredLayer(map, data) {
  const style = { color: '#6ac9da', weight: 1, fillColor: '#428b9c', fillOpacity: .44 };
  return L.geoJSON(data, {
    style, pointToLayer: (_, latlng) => L.circleMarker(latlng, { ...style, radius: 4 }), interactive: false,
  }).addTo(map);
}

export function addRepeaterGroups(map, snapshot) {
  for (const cell of snapshot.cells) {
    if (!Array.isArray(cell.center) || cell.center.length !== 2 || !cell.center.every(Number.isFinite)
        || !Number.isInteger(cell.known) || cell.known < 1) continue;
    const label = `${cell.known} known ${cell.known === 1 ? 'repeater' : 'repeaters'} in this area`;
    const icon = document.createElement('span');
    icon.className = 'map-node';
    icon.textContent = cell.known;
    const [lon, lat] = cell.center;
    const marker = L.marker([lat, lon], {
      title: label,
      icon: L.divIcon({ html: icon, className: 'node-marker', iconSize: [28, 28], iconAnchor: [14, 14] }),
    }).addTo(map);
    marker.getElement().setAttribute('aria-label', label);
    const content = document.createElement('div');
    const headline = document.createElement('strong');
    headline.textContent = label;
    const description = document.createElement('p');
    const activity = Number.isInteger(cell.recentlySeen)
      ? `${cell.recentlySeen} seen in the ${snapshot.activeHours} hours before this snapshot.` : 'Recent observations unavailable.';
    description.textContent = `Approximate marker for a ${snapshot.gridDegrees}° grid area. ${activity}`;
    content.append(headline, description);
    marker.bindPopup(content);
  }
}
