import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dspExcludedNames, excludeNoiseCraftDsp } from './strudel-dsp-exclusion.mjs';
import { excludedStrudelNames } from './strudel-excluded-names.mjs';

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
const allowedPackages = new Set([...Object.keys(packages), 'hs2js', 'mondo']);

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
    'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'packages', 'website/src/metadata_parser.js',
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
  // The editor can supply a historical analyser frame selected by its output clock.
  const scopeFile = 'packages/webaudio/scope.mjs';
  replace(scopeFile, '    trigger = 0,', '    trigger = 0,\n    analysisData,');
  replace(scopeFile, '  let canvas = ctx.canvas;\n\n  if (!analyser) {', `  let canvas = ctx.canvas;
  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('time', id);

  if (!dataArray) {`);
  replace(scopeFile, "  const dataArray = getAnalyzerData('time', id);\n", '');
  replace(scopeFile, '  const bufferSize = analyser.frequencyBinCount;\n  let triggerIndex',
    '  const bufferSize = dataArray.length;\n  let triggerIndex');
  replace(scopeFile, "max = 0, ctx = getDrawContext(), id = 1 } = {},", 'max = 0, ctx = getDrawContext(), id = 1, analysisData } = {},');
  replace(scopeFile, '  if (!analyser) {\n    ctx.beginPath();', `  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('frequency', id);
  if (!dataArray) {
    ctx.beginPath();`);
  replace(scopeFile, "  const dataArray = getAnalyzerData('frequency', id);\n", '');
  replace(scopeFile, '  const bufferSize = analyser.frequencyBinCount;', '  const bufferSize = dataArray.length;');
  replace(scopeFile, '      analysers[id] && drawFrequencyScope(analysers[id], config);',
    '      if (analysers[id] || config.analysisData) drawFrequencyScope(analysers[id], config);');
  const spectrumFile = 'packages/webaudio/spectrum.mjs';
  replace(spectrumFile, 'ctx = getDrawContext(), id = 1, color } = {},', 'ctx = getDrawContext(), id = 1, color, analysisData } = {},');
  replace(spectrumFile, '  if (!analyser) {', `  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('frequency', id);
  if (!dataArray) {`);
  replace(spectrumFile, "  const dataArray = getAnalyzerData('frequency', id);\n", '');
  replace(spectrumFile, '  const bufferSize = analyser.frequencyBinCount;', '  const bufferSize = dataArray.length;');
  // WebKit can decode a padded soundfont WAV to an empty buffer. Pass the exact decoded bytes.
  replace('packages/soundfonts/fontloader.mjs', `const datalen = zone.file.length;
      const arraybuffer = new ArrayBuffer(datalen);
      const view = new Uint8Array(arraybuffer);
      const decoded = atob(zone.file);`, `const decoded = atob(zone.file);
      const arraybuffer = new ArrayBuffer(decoded.length);
      const view = new Uint8Array(arraybuffer);`);
  // Tidal needs a context for identifier lookup. Pass the same bindings as the
  // JavaScript evaluator and leave the REPL's global d1–d9 registration out.
  const tidalFile = 'packages/tidal/tidal.mjs';
  const tidalSource = read(tidalFile);
  const tidalInit = tidalSource.match(/export async function initTidal\(\) \{[^}]+window\.d9[^}]+\}/)?.[0];
  if (!tidalInit) throw new Error('The pinned Tidal initialization changed.');
  replace(tidalFile, tidalInit, 'export const initTidal = loadParser;');
  replace(tidalFile, 'export function tidal(code, offset = 0)', 'export function tidal(code, offset = 0, scope = globalThis)');
  replace(tidalFile, 'return evaluate(code, window, {', 'return evaluate(code, scope, {');
  // Strudel only uses SalatRepl to compile a graph. Use that compiler directly
  // so its standalone player, MIDI input and recording never enter the bundle.
  const kabelFile = 'packages/kabelsalat/kabelsalat.mjs';
  const kabelSource = read(kabelFile);
  const kabelRepl = kabelSource.slice(kabelSource.indexOf('let kabel;'), kabelSource.indexOf('registerWorklet(workletUrl);'));
  if (!kabelRepl.startsWith('let kabel;') || !kabelRepl.includes('new SalatRepl')) {
    throw new Error('The pinned Kabelsalat compiler integration changed.');
  }
  replace(kabelFile, kabelRepl, `import * as graph from '@kabelsalat/core';
import * as units from '@kabelsalat/lib';
const compileKabel = code => graph.evaluate(code, { ...graph, ...units }).compile({ log: false });

`);
  const fromKabel = createRequire(join(scratch, 'packages/kabelsalat/package.json'));
  const fromKabelLib = createRequire(fromKabel.resolve('@kabelsalat/lib'));
  const kabelManifest = fromKabelLib.resolve('@kabelsalat/core/package.json');
  const kabelCore = join(dirname(kabelManifest), JSON.parse(readFileSync(kabelManifest, 'utf8')).module);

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
    resolve: { alias: { '@kabelsalat/core': kabelCore } },
    plugins: [
      {
        name: 'soundfont-parser-global',
        enforce: 'pre',
        transform(code, id) {
          if (id.includes('/soundfont2/') && code.includes('(window,')) {
            return code.replace('(window,', '(globalThis,');
          }
        },
      },
      {
        name: 'pinned-music-package-boundary',
        generateBundle() {
          const prefix = join(scratch, 'packages') + '/';
          for (const id of this.getModuleIds()) {
            if (!id.startsWith(prefix)) continue;
            const path = id.slice(prefix.length);
            if (!allowedPackages.has(path.split('/')[0])
              || /^core\/(?:repl|cyclist|neocyclist|zyklus|clockworker)\./.test(path)) {
              this.error(`Unexpected module in the music build: ${path}`);
            }
          }
        },
      },
      bundleWorklet(),
    ],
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
  cpSync(join(scratch, 'website/src/metadata_parser.js'), join(staged, 'metadata-parser.mjs'));
  writeFileSync(join(staged, 'metadata-parser.d.mts'), [
    'export interface PatternMetadata {',
    '  readonly title?: string;',
    '  readonly version?: string;',
    '  readonly [tag: string]: string | readonly string[] | undefined;',
    '}',
    'export function getMetadata(source: string): PatternMetadata;',
    '',
  ].join('\n'));
  // Drop the Kabelsalat worklet and the Dough engine, then record their names as strudel.cc only.
  excludeNoiseCraftDsp(staged);
  writeFileSync(join(staged, 'excluded-names.json'),
    JSON.stringify([...new Set([...excludedStrudelNames(scratch), ...dspExcludedNames])].sort(), null, 2) + '\n');
  if (process.argv.includes('--check')) {
    const files = directory => readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && !['COMMIT', 'README.md'].includes(entry.name))
      .map(entry => join(entry.parentPath, entry.name).slice(directory.length + 1)).sort();
    const expected = files(staged);
    if (JSON.stringify(files(vendor)) !== JSON.stringify(expected)
      || expected.some(file => !readFileSync(join(staged, file)).equals(readFileSync(join(vendor, file))))) {
      throw new Error('The rebuilt packages differ from the vendored files.');
    }
  } else {
    for (const directory of [...Object.keys(packages), 'chunks']) {
      rmSync(join(vendor, directory), { recursive: true, force: true });
    }
    mkdirSync(vendor, { recursive: true });
    cpSync(staged, vendor, { recursive: true });
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
