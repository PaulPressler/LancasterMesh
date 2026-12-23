import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containsPoint, fetchRepeaters, summarizeRepeaters } from '../scripts/corescope.mjs';

const boundary = { type: 'Polygon', coordinates: [[[-83, 39], [-82, 39], [-82, 40], [-83, 40], [-83, 39]]] };
const now = new Date('2026-12-23T16:00:00Z');

test('geographic filtering handles edges, holes, and separate polygons', () => {
  const hole = [[-82.7, 39.2], [-82.3, 39.2], [-82.3, 39.6], [-82.7, 39.6], [-82.7, 39.2]];
  const separate = [[-81, 38], [-80, 38], [-80, 39], [-81, 39], [-81, 38]];
  const geometry = { type: 'MultiPolygon', coordinates: [[...boundary.coordinates, hole], [separate]] };
  assert.equal(containsPoint(geometry, [-83, 39.8]), true);
  assert.equal(containsPoint(geometry, [-82.5, 39.4]), false);
  assert.equal(containsPoint(geometry, [-80.5, 38.3]), true);
  assert.equal(containsPoint(geometry, [-81.5, 39.4]), false);
});

test('the public snapshot contains coarse cell counts and observation times', () => {
  const nodes = [
    { id: 'a', position: [-82.61123, 39.71123], seenAt: Date.parse('2026-12-23T13:00:00Z') },
    { id: 'b', name: 'Unreviewed source name', position: [-82.61200, 39.71100], seenAt: Date.parse('2026-12-22T15:58:00Z') },
    { id: 'outside', position: [-81, 39.6], seenAt: now.getTime() },
    { id: 'without-location', position: null, seenAt: now.getTime() },
  ];
  const options = { gridDegrees: .05, activeHours: 24, publicRepeaterNames: { a: 'Public repeater label' } };
  const result = summarizeRepeaters(nodes, boundary, options, now);
  assert.deepEqual(result.metrics, { known: 2, recentlySeen: 1, latestSeen: '2026-12-23T13:00:00.000Z' });
  assert.deepEqual(result.cells, [{ center: [-82.625, 39.725], known: 2, recentlySeen: 1,
    latestSeen: '2026-12-23T13:00:00.000Z', names: ['Public repeater label'] }]);
  assert.deepEqual(summarizeRepeaters(nodes, boundary, { gridDegrees: .05, activeHours: 24 }, now).cells[0].names, []);
  assert.equal(summarizeRepeaters([{ ...nodes[0], seenAt: NaN }], boundary, options, now).metrics.recentlySeen, null);
  assert.throws(() => summarizeRepeaters(nodes, boundary, { ...options, gridDegrees: .01 }, now), /privacy grid/);
});

test('the adapter requires complete pagination and accepts nullable coordinates', async () => {
  const config = { apiVersion: 'corescope-v1', apiBase: 'https://example.com/api/', timeoutMs: 2000, maxPages: 3, pageSize: 1 };
  const nodes = [
    { public_key: 'one', role: 'repeater', lat: 39.7, lon: -82.6, last_seen: now.toISOString() },
    { public_key: 'two', role: 'repeater', lat: null, lon: null, last_seen: now.toISOString() },
  ];
  const body = i => Response.json({ nodes: [nodes[i]], total: 2 });
  const result = await fetchRepeaters(config, async url => {
    assert.equal(url.searchParams.get('role'), 'repeater');
    assert.equal(url.searchParams.has('region'), false);
    return body(Number(url.searchParams.get('offset')));
  });
  assert.deepEqual(result[0].position, [-82.6, 39.7]);
  assert.equal(result[1].position, null);
  await assert.rejects(fetchRepeaters(config, async () => body(0)), /incomplete or overlapping/);
  await assert.rejects(fetchRepeaters(config, async () => Response.json({ unexpected: [] })), /Unexpected CoreScope node page/);
});
