import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const vendor = join(root, 'vendor/strudel');
const revision = readFileSync(join(vendor, 'COMMIT'), 'utf8').trim();
if (!/^[\da-f]{40}$/.test(revision)) throw new Error('Expected the full pinned Strudel commit.');

const packages = {
  core: '@strudel/core',
  pattern: '@strudel/pattern',
  mini: '@strudel/mini',
  tonal: '@strudel/tonal',
  transpiler: '@strudel/transpiler',
  draw: '@strudel/draw',
  webaudio: '@strudel/webaudio',
  superdough: 'superdough',
  soundfonts: '@strudel/soundfonts',
  xen: '@strudel/xen',
  edo: '@strudel/edo',
  tidal: '@strudel/tidal',
  mondough: '@strudel/mondo',
  dough: '@strudel/dough',
  kabelsalat: '@strudel/kabelsalat',
};

const scratch = mkdtempSync(join(root, 'node_modules/.strudel-build-'));
const upstream = join(homedir(), 'src/strudel-upstream');
const read = file => readFileSync(join(scratch, file), 'utf8');
const write = (file, content) => writeFileSync(join(scratch, file), content);

function replace(file, before, after = '') {
  const source = read(file);
  if (source.split(before).length !== 2) throw new Error(`The pinned source changed in ${file}.`);
  write(file, source.replace(before, after));
}

try {
  const archive = execFileSync('git', [
    '-C', upstream, 'archive', revision, 'LICENSE', 'package.json',
    'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'packages',
  ], { maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-'], { cwd: scratch, input: archive });
  const filter = [...Object.values(packages), 'vite-plugin-bundle-audioworklet'].flatMap(name => ['--filter', `${name}...`]);
  // The upstream lock contains registry packages. No lifecycle scripts run during installation.
  execFileSync('npm', ['exec', '--yes', '--package', 'pnpm@10.15.0', '--', 'pnpm', ...filter,
    'install', '--frozen-lockfile', '--ignore-scripts'], { cwd: scratch, stdio: 'inherit' });

  // Keep the upstream entry points and Pattern identity. Drop the REPL before linking.
  replace('packages/core/index.mjs', "import createClock from './zyklus.mjs';\n");
  replace('packages/core/index.mjs', 'export { controls, createClock };', 'export { controls };');
  replace('packages/core/index.mjs', "export * from './cyclist.mjs';\n");
  replace('packages/core/index.mjs', "export * from './repl.mjs';\n");
  replace('packages/webaudio/webaudio.mjs', "import * as strudel from '@strudel/core';",
    "import { Pattern, logger } from '@strudel/core';");
  replace('packages/webaudio/webaudio.mjs', 'const { Pattern, logger, repl } = strudel;\n');
  replace('packages/webaudio/index.mjs', "export * from './webaudio.mjs';",
    "export { webaudioOutput, renderPatternAudio } from './webaudio.mjs';");
  // The Tune and editor transports still supply their explicitly scheduled duration and time.
  replace('packages/webaudio/webaudio.mjs', 'export const webaudioOutput = (hap, t, cps) => {',
    `export const webaudioOutput = (hap, t, cps, scheduledCps, scheduledTime) => {
  if (scheduledTime !== undefined) {
    return superdough(hap2value(hap), scheduledTime, cps, scheduledCps, hap.whole?.begin.valueOf());
  }`);

  // The SoundFont parser's UMD preamble probes window even on its CommonJS path.
  const require = createRequire(join(scratch, 'packages/core/package.json'));
  const { build } = await import(pathToFileURL(require.resolve('vite'))).then(module => module.default ?? module);
  const { default: bundleWorklet } = await import(pathToFileURL(
    join(scratch, 'packages/vite-plugin-bundle-audioworklet/vite-plugin-bundle-audioworklet.js')));
  const manifests = Object.keys(packages).map(directory => {
    const manifest = JSON.parse(read(`packages/${directory}/package.json`));
    return [directory, manifest];
  });
  const entry = Object.fromEntries(manifests.map(([directory, manifest]) =>
    [directory, join(scratch, 'packages', directory, manifest.main)]));
  const staged = join(scratch, 'build');
  await build({
    root: scratch,
    configFile: false,
    publicDir: false,
    plugins: [{
      name: 'soundfont-parser-global',
      enforce: 'pre',
      transform(code, id) {
        if (id.includes('/soundfont2/') && code.includes('(window,')) {
          return code.replace('(window,', '(globalThis,');
        }
      },
    }, bundleWorklet()],
    build: {
      outDir: staged,
      target: 'esnext',
      minify: false,
      lib: { entry, formats: ['es'], fileName: (_, name) => `${name}/index.mjs` },
      rollupOptions: { output: { chunkFileNames: 'chunks/[name]-[hash].mjs' } },
    },
  });

  for (const [directory, manifest] of manifests) {
    const { name, version, license, author, repository } = manifest;
    writeFileSync(join(staged, directory, 'package.json'), JSON.stringify(
      { name, version, license, author, repository, type: 'module', main: './index.mjs' }, null, 2) + '\n');
  }
  cpSync(join(scratch, 'LICENSE'), join(staged, 'LICENSE'));
  for (const directory of [...Object.keys(packages), 'chunks']) {
    rmSync(join(vendor, directory), { recursive: true, force: true });
  }
  mkdirSync(vendor, { recursive: true });
  cpSync(staged, vendor, { recursive: true });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
