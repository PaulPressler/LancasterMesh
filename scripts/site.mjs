import { cp, mkdir, readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const mode = process.argv[2];
const root = resolve(import.meta.dirname, '..');
process.chdir(root);

function run(command, args) {
  return spawn(command, args, { stdio: 'inherit' });
}

function finished(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${child.spawnfile} exited with ${signal ?? code}`)));
  });
}

const output = '.cache/site';
await mkdir(join(output, 'vendor'), { recursive: true });
await cp('node_modules/leaflet/dist/leaflet.js', join(output, 'vendor/leaflet.js'));
await cp('node_modules/leaflet/dist/leaflet.css', join(output, 'vendor/leaflet.css'));
await cp('node_modules/leaflet/dist/images', join(output, 'vendor/images'), { recursive: true });
await cp('node_modules/leaflet/LICENSE', join(output, 'vendor/leaflet-LICENSE.txt'));
for (const font of ['ibm-plex-sans', 'ibm-plex-mono']) {
  const source = `node_modules/@fontsource/${font}`;
  for (const file of await readdir(join(source, 'files'))) {
    if (/^ibm-plex-(?:sans|mono)-latin-(?:400|500|600|700)-normal\.woff2$/.test(file)) {
      await cp(join(source, 'files', file), join(output, 'vendor', file));
    }
  }
  await cp(join(source, 'LICENSE'), join(output, 'vendor', `${font}-LICENSE.txt`));
}

const tailwind = require.resolve('@tailwindcss/cli/package.json');
const { bin } = require(tailwind);
const cli = resolve(tailwind, '..', bin.tailwindcss);
const css = ['-i', 'assets/css/site.css', '-o', join(output, 'site.css')];
await finished(run(process.execPath, [cli, ...css, ...(mode === 'build' ? ['--minify'] : [])]));

const { default: getHugoBinary } = await import('hugo-extended');
const hugo = await getHugoBinary();

const extra = process.argv.slice(3);
if (mode === 'dev') {
  const watcher = run(process.execPath, [cli, ...css, '--watch=always']);
  try {
    await finished(run(hugo, ['server', '--bind', '127.0.0.1', '--disableFastRender', ...extra]));
  } finally {
    watcher.kill();
  }
} else {
  await finished(run(hugo, ['--minify', ...extra]));
}
