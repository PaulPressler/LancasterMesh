import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parse } from 'yaml';
import { fetchRepeaters, summarizeRepeaters } from './corescope.mjs';

const root = resolve(import.meta.dirname, '..');
const { network, coverage } = parse(await readFile(resolve(root, 'data/site.yaml'), 'utf8'));
const output = resolve(root, 'static', coverage.snapshot);
const boundary = JSON.parse(await readFile(resolve(root, 'static', coverage.boundary), 'utf8'));
const signature = createHash('sha256').update(JSON.stringify([network.apiBase, network.apiVersion,
  network.gridDegrees, network.publicRepeaterNames, coverage.activeHours, boundary])).digest('hex');

async function refresh() {
  const cached = await readFile(output, 'utf8').then(JSON.parse).catch(() => null);
  const age = Date.now() - Date.parse(cached?.fetchedAt);
  if (!process.argv.includes('--force') && cached?.signature === signature
      && age >= 0 && age < network.cacheMinutes * 60_000) {
    console.log(`Using network snapshot fetched ${cached.fetchedAt}.`);
    return;
  }

  const nodes = await fetchRepeaters(network);
  const snapshot = summarizeRepeaters(nodes, boundary, { ...network, activeHours: coverage.activeHours });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify({ ...snapshot, signature }, null, 2)}\n`);
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`Saved snapshot of ${snapshot.metrics.known} local repeaters at ${snapshot.fetchedAt}.`);
}

try {
  await refresh();
} catch (error) {
  console.error(`Network snapshot could not be refreshed. Any previous snapshot is still available. ${error.message}`);
  process.exitCode = 1;
}
