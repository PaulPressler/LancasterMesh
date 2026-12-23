function onSegment([x, y], [ax, ay], [bx, by]) {
  const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
  return Math.abs(cross) < 1e-10 && x >= Math.min(ax, bx) && x <= Math.max(ax, bx)
    && y >= Math.min(ay, by) && y <= Math.max(ay, by);
}

function inRing(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1];
    const b = ring[i];
    if (onSegment(point, a, b)) return true;
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function containsPoint(boundary, point) {
  const geometry = boundary.type === 'Feature' ? boundary.geometry : boundary;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('Service area must use Polygon or MultiPolygon.');
  return polygons.some(([outer, ...holes]) => inRing(point, outer) && !holes.some(hole => inRing(point, hole)));
}

export function readCoreScopePage(body) {
  if (!Array.isArray(body?.nodes) || !Number.isSafeInteger(body.total) || body.total < body.nodes.length) {
    throw new Error('Unexpected CoreScope node page. Check the API adapter before refreshing.');
  }
  return {
    total: body.total,
    nodes: body.nodes.map(node => {
      if (node?.role !== 'repeater' || typeof node.public_key !== 'string'
          || !Object.hasOwn(node, 'lat') || !Object.hasOwn(node, 'lon') || !Object.hasOwn(node, 'last_seen')) {
        throw new Error('Unexpected CoreScope repeater fields. Check the API adapter before refreshing.');
      }
      const position = Number.isFinite(node.lon) && Math.abs(node.lon) <= 180
        && Number.isFinite(node.lat) && Math.abs(node.lat) <= 90 ? [node.lon, node.lat] : null;
      return { id: node.public_key, position, seenAt: Date.parse(node.last_seen) };
    }),
  };
}

export async function fetchRepeaters(config, fetchPage = fetch) {
  if (config.apiVersion !== 'corescope-v1') throw new Error(`Unsupported network adapter ${config.apiVersion}.`);
  const nodes = new Map();
  let total;
  let offset = 0;
  for (let page = 0; page < config.maxPages; page++) {
    const url = new URL('nodes', config.apiBase.endsWith('/') ? config.apiBase : `${config.apiBase}/`);
    url.search = new URLSearchParams({ role: 'repeater', sortBy: 'name', limit: config.pageSize, offset });
    const response = await fetchPage(url, {
      signal: AbortSignal.timeout(config.timeoutMs),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`CoreScope returned HTTP ${response.status}.`);
    const parsed = readCoreScopePage(await response.json());
    total ??= parsed.total;
    if (parsed.total !== total) throw new Error('The upstream total changed during pagination. Try refreshing again.');
    for (const node of parsed.nodes) nodes.set(node.id, node);
    offset += parsed.nodes.length;
    if (offset >= total && nodes.size === total) return [...nodes.values()];
    if (!parsed.nodes.length || offset >= total) break;
  }
  throw new Error('CoreScope pagination returned an incomplete or overlapping repeater list.');
}

export function summarizeRepeaters(nodes, boundary, { gridDegrees, activeHours, publicRepeaterNames = {} }, now = new Date()) {
  if (!Number.isFinite(gridDegrees) || gridDegrees < 0.05) throw new Error('Use a privacy grid of at least 0.05°.');
  const cutoff = now.getTime() - activeHours * 3_600_000;
  const publicNames = new Map(Object.entries(publicRepeaterNames));
  const cells = new Map();
  let known = 0;
  let recentlySeen = 0;
  let timed = 0;
  let latestSeen = 0;
  for (const node of nodes) {
    if (!node.position || !containsPoint(boundary, node.position)) continue;
    known++;
    const validTime = node.seenAt > 0 && node.seenAt <= now.getTime();
    const active = validTime && node.seenAt >= cutoff;
    if (validTime) {
      timed++;
      latestSeen = Math.max(latestSeen, node.seenAt);
    }
    if (active) recentlySeen++;

    const [gx, gy] = node.position.map(value => Math.floor(value / gridDegrees));
    const key = `${gx},${gy}`;
    if (!cells.has(key)) {
      // Select an anchor using the grid and boundary alone, never the private source position.
      const candidates = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75],
        [0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75]];
      const center = candidates.map(([x, y]) => [(gx + x) * gridDegrees, (gy + y) * gridDegrees])
        .find(point => containsPoint(boundary, point));
      cells.set(key, { center, known: 0, recentlySeen: 0, timed: 0, latestSeen: 0, names: new Set() });
    }
    const cell = cells.get(key);
    cell.known++;
    if (validTime) {
      cell.timed++;
      cell.latestSeen = Math.max(cell.latestSeen, node.seenAt);
    }
    if (active) cell.recentlySeen++;
    const publicName = publicNames.get(node.id);
    if (typeof publicName === 'string' && publicName.trim()) cell.names.add(publicName.trim());
  }
  return {
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    activeHours,
    gridDegrees,
    metrics: { known, recentlySeen: timed === known ? recentlySeen : null, latestSeen: latestSeen ? new Date(latestSeen).toISOString() : null },
    cells: [...cells.values()].filter(cell => cell.center).map(cell => ({
      center: cell.center.map(value => Number(value.toFixed(5))),
      known: cell.known,
      recentlySeen: cell.timed === cell.known ? cell.recentlySeen : null,
      latestSeen: cell.latestSeen ? new Date(cell.latestSeen).toISOString() : null,
      names: [...cell.names].sort(),
    })),
  };
}
