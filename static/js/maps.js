const attribution = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>';
export const observationTime = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: 'America/New_York' });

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
    minZoom: 8, maxZoom: 13, zoomSnap: picker ? .5 : .1, zoomDelta: .5, zoomControl: picker,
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
  const areaCenter = data.boundary?.properties?.center;
  const center = Array.isArray(areaCenter) ? L.GeoJSON.coordsToLatLng(areaCenter) : focusBounds.getCenter();
  const overview = L.latLngBounds(config.towns.filter(town => town.major).map(town => [town.lat, town.lon]));
  const lancaster = config.towns.find(town => town.name === 'Lancaster');
  const zoomToLancaster = () => map.setView(lancaster ? [lancaster.lat, lancaster.lon] : center, config.lancasterZoom, { animate: false });
  function reset() {
    map.setMinZoom(8);
    map.setMinZoom(map.getBoundsZoom(fullBounds, true));
    if (picker) map.fitBounds(focusBounds, { padding: [20, 28], animate: false });
    else map.fitBounds(overview.isValid() ? overview.pad(.14) : focusBounds, {
      paddingTopLeft: [22, 24], paddingBottomRight: [52, 36], maxZoom: config.lancasterZoom, animate: false,
    });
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
  if (!picker) L.control.scale({ metric: false, position: 'topleft' }).addTo(map);
  return { map, reset, zoomToLancaster };
}

export function addMeasuredLayer(map, data) {
  const style = { color: '#6ac9da', weight: 1, fillColor: '#428b9c', fillOpacity: .44 };
  return L.geoJSON(data, {
    style, pointToLayer: (_, latlng) => L.circleMarker(latlng, { ...style, radius: 4 }), interactive: false,
  }).addTo(map);
}

function placeRepeaterLabels(map, markers) {
  const container = map.getContainer();
  const viewport = container.getBoundingClientRect();
  const controls = container.parentElement.querySelector('.map-controls');
  const occupied = [...container.querySelectorAll('.town-label span, .leaflet-control'), controls]
    .filter(Boolean).map(element => element.getBoundingClientRect());
  const pins = markers.map(({ marker, namesLabel }) => ({
    pin: marker.getElement().getBoundingClientRect(), namesLabel,
  }));
  occupied.push(...pins.map(({ pin }) => pin));

  for (const { pin, namesLabel } of pins) {
    if (!namesLabel) continue;
    namesLabel.style.visibility = 'hidden';
    if (pin.right <= viewport.left || pin.left >= viewport.right || pin.bottom <= viewport.top || pin.top >= viewport.bottom) continue;

    const { width, height } = namesLabel.getBoundingClientRect();
    const middleX = pin.left + (pin.width - width) / 2;
    const middleY = pin.top + (pin.height - height) / 2;
    const above = pin.top - height - 5;
    const below = pin.bottom + 5;
    const positions = [[pin.right + 5, middleY], [pin.left - width - 5, middleY],
      [middleX, above], [middleX, below],
      [pin.left, above], [pin.right - width, above], [pin.left, below], [pin.right - width, below]];
    const placement = positions.map(([x, y]) => new DOMRect(x, y, width, height)).find(box => (
      box.left >= viewport.left + 4 && box.right <= viewport.right - 4
      && box.top >= viewport.top + 4 && box.bottom <= viewport.bottom - 4
      && !occupied.some(other => box.left < other.right + 2 && box.right > other.left - 2
        && box.top < other.bottom + 2 && box.bottom > other.top - 2)
    ));
    if (!placement) continue;
    namesLabel.style.transform = `translate(${placement.left - pin.left}px, ${placement.top - pin.top}px)`;
    namesLabel.style.visibility = 'visible';
    occupied.push(placement);
  }
}

export function addRepeaterGroups(map, snapshot) {
  const markers = [];
  for (const cell of snapshot.cells) {
    if (!Array.isArray(cell.center) || cell.center.length !== 2 || !cell.center.every(Number.isFinite)
        || !Number.isInteger(cell.known) || cell.known < 1) continue;
    const label = `${cell.known} known ${cell.known === 1 ? 'repeater' : 'repeaters'} in this area`;
    const names = Array.isArray(cell.names) ? cell.names : [];
    const markerContent = document.createElement('div');
    const icon = document.createElement('span');
    icon.className = 'map-node';
    icon.textContent = cell.known;
    markerContent.append(icon);
    let namesLabel;
    if (names.length) {
      namesLabel = document.createElement('span');
      namesLabel.className = 'map-node-names';
      namesLabel.setAttribute('aria-hidden', 'true');
      for (const name of names) {
        const row = document.createElement('span');
        row.textContent = name;
        namesLabel.append(' ', row);
      }
      markerContent.append(' ', namesLabel);
    }
    const [lon, lat] = cell.center;
    const accessibleName = names.length ? `${cell.known} ${names.join(' ')} · Repeater group` : label;
    const marker = L.marker([lat, lon], {
      title: accessibleName,
      icon: L.divIcon({ html: markerContent, className: 'node-marker', iconSize: [28, 28], iconAnchor: [14, 14] }),
    }).addTo(map);
    marker.getElement().setAttribute('aria-label', accessibleName);
    markers.push({ marker, namesLabel });
    const content = document.createElement('div');
    const headline = document.createElement('strong');
    headline.textContent = label;
    const description = document.createElement('p');
    const activity = Number.isInteger(cell.recentlySeen)
      ? `${cell.recentlySeen} seen in the ${snapshot.activeHours} hours before this snapshot.` : 'Recent observations unavailable.';
    description.textContent = `Approximate marker for a ${snapshot.gridDegrees}° grid area. ${activity}`;
    content.append(headline, description);
    if (names.length) {
      const list = document.createElement('p');
      list.textContent = names.join(' · ');
      headline.after(list);
    }
    const latestSeen = Date.parse(cell.latestSeen);
    if (Number.isFinite(latestSeen)) {
      const latest = document.createElement('p');
      const time = document.createElement('time');
      time.dateTime = cell.latestSeen;
      time.textContent = observationTime.format(latestSeen);
      latest.append('Last observed ', time);
      content.append(latest);
    }
    marker.bindPopup(content);
  }

  if (markers.some(({ namesLabel }) => namesLabel)) {
    const updateLabels = () => placeRepeaterLabels(map, markers);
    map.on('moveend resize', updateLabels);
    updateLabels();
    document.fonts.ready.then(updateLabels);
  }
}
