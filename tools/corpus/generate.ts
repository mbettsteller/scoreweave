import { execFileSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdtempSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const expectedCounts = { tunes: 31, examples: 534 };
const repository = join(import.meta.dirname, '../..');
const upstream = join(homedir(), 'src/strudel-upstream');
const require = createRequire(import.meta.url);

export type CorpusItem = {
  suite: keyof typeof expectedCounts;
  title: string;
  source: string;
  cycles: number;
  events: string[];
};

type ExceptionReason = { id: string; reason: string };
export type CorpusException = ExceptionReason & (
  | { kind: 'repl' }
  | { kind: 'hardware'; warnings: string[] }
);

type ExceptionManifest = {
  upstreamCommit: string;
  repl: (ExceptionReason & { cases: string[] })[];
  hardware: (ExceptionReason & { cases: Record<string, string[]> })[];
};

function readCorpusExceptions(upstreamCommit: string, titles: ReadonlySet<string>) {
  const manifest: ExceptionManifest = JSON.parse(readFileSync(new URL('./exceptions.json', import.meta.url), 'utf8'));
  if (manifest.upstreamCommit !== upstreamCommit) {
    throw new Error('Review tools/corpus/exceptions.json for the new pinned upstream commit.');
  }

  const exceptions = new Map<string, CorpusException>();
  function add(title: string, exception: CorpusException) {
    if (!titles.has(title) || exceptions.has(title) || !exception.id.trim() || !exception.reason.trim()) {
      throw new Error(`Invalid or duplicated corpus exception for ${title}.`);
    }
    exceptions.set(title, exception);
  }

  for (const { id, reason, cases } of manifest.repl) {
    for (const title of cases) add(title, { kind: 'repl', id, reason });
  }
  for (const { id, reason, cases } of manifest.hardware) {
    for (const [title, warnings] of Object.entries(cases)) {
      if (!warnings.length || warnings.some(warning => !warning.trim())) {
        throw new Error(`Missing diagnostic names for corpus exception ${title}.`);
      }
      add(title, { kind: 'hardware', id, reason, warnings });
    }
  }
  return exceptions;
}

type UpstreamReport = {
  testResults: { name: string; assertionResults: { ancestorTitles: string[]; title: string; status: string }[] }[];
};

export function upstreamClone() {
  return existsSync(join(upstream, '.git')) ? upstream : undefined;
}

function run(cwd: string, log: string, command: string, args: string[],
  { stdout, env }: { stdout?: string; env?: NodeJS.ProcessEnv } = {},
) {
  const logFile = openSync(log, 'a');
  const output = stdout ? openSync(stdout, 'w') : logFile;
  try {
    execFileSync('timeout', ['--kill-after=5s', '120s', command, ...args], { cwd, env, stdio: ['ignore', output, logFile] });
  } catch (error) {
    throw new Error(`${command} ${args.join(' ')} failed. See ${log}`, { cause: error });
  } finally {
    if (stdout) closeSync(output);
    closeSync(logFile);
  }
}

function tuneCycles(checkout: string): Record<string, number> {
  // Read only the literal from runtime.mjs. Its other imports initialize the upstream test runtime.
  const runtime = readFileSync(join(checkout, 'test/runtime.mjs'), 'utf8');
  const table = /^export const testCycles = (\{[\s\S]*?^\});/m.exec(runtime)?.[1];
  if (!table) throw new Error('Missing testCycles table in upstream test/runtime.mjs.');
  return JSON.parse(table.replace(/^(\s*)(\w+):/gm, '$1"$2":').replace(/,\s*\}$/, '\n}'));
}

export function parseCorpusSnapshot(snapshot: string): unknown {
  // Vitest's array display escapes quotes but preserves the event's backslashes.
  // Escape them for JSON so parsing the display does not decode event text again.
  const json = snapshot.trim().replace(/\\(?!")/g, '\\\\').replace(/,\s*\]$/, '\n]');
  return JSON.parse(json);
}

function collectSuite(
  checkout: string,
  report: UpstreamReport,
  suite: CorpusItem['suite'],
  inputs: Map<string, { source: string; cycles: number }[]>,
): CorpusItem[] {
  const filename = `${suite}.test.mjs`;
  const assertions = report.testResults.find(result => basename(result.name) === filename)?.assertionResults ?? [];
  const snapshots: Record<string, string> = require(join(checkout, `test/__snapshots__/${filename}.snap`));
  if (assertions.length !== expectedCounts[suite] || Object.keys(snapshots).length !== assertions.length) {
    throw new Error(`${filename} produced ${assertions.length} tests and ${Object.keys(snapshots).length} snapshots.`);
  }
  return assertions.map(({ ancestorTitles, title, status }) => {
    const key = [...ancestorTitles, title].join(' > ') + ' 1';
    const candidates = inputs.get(title);
    if (status !== 'passed' || !Object.hasOwn(snapshots, key) || candidates?.length !== 1) {
      throw new Error(`Could not pair a passing upstream snapshot with its input for ${key}.`);
    }
    inputs.delete(title);
    const { source, cycles } = candidates[0];
    // These upstream snapshots are arrays of compact Hap.show(true) strings with a trailing comma.
    const events = parseCorpusSnapshot(snapshots[key]);
    if (!Array.isArray(events) || !events.every(event => typeof event === 'string')) {
      throw new Error(`Expected an array of event strings for ${key}.`);
    }
    return { suite, title, source, cycles, events };
  });
}

function queryUpstreamRepl(checkout: string, directory: string, cases: CorpusItem[], baseCps: number, sampleWav: Uint8Array) {
  const script = 'test/scoreweave-repl-oracle.test.mjs';
  const requestsPath = join(directory, 'repl-requests.json');
  const resultsPath = join(directory, 'repl-results.json');
  const samplePath = join(directory, 'repl-sax.wav');
  copyFileSync(new URL('./repl-oracle.mjs', import.meta.url), join(checkout, script));
  writeFileSync(samplePath, sampleWav);
  writeFileSync(requestsPath, JSON.stringify({
    baseCps, resultsPath, samplePath,
    cases: cases.map(({ title, source, cycles }) => ({ title, source, cycles })),
  }));
  run(checkout, join(directory, 'repl.log'), './node_modules/.bin/vitest', [
    'run', '--maxWorkers=1', '--minWorkers=1', script,
  ], { env: { ...process.env, SCOREWEAVE_REPL_REQUESTS: requestsPath } });
  const results: Record<string, string[]> = JSON.parse(readFileSync(resultsPath, 'utf8'));
  for (const { title } of cases) {
    if (!Array.isArray(results[title]) || results[title].some(event => typeof event !== 'string')) {
      throw new Error(`Missing upstream REPL events for ${title}.`);
    }
  }
  return results;
}

export async function generateCorpus(repl?: { baseCps: number; sampleWav: Uint8Array }) {
  const clone = upstreamClone();
  if (!clone) throw new Error(`Corpus did not run. The pinned upstream clone is missing at ${upstream}.`);

  const pin = join(repository, 'vendor/strudel/COMMIT');
  if (!existsSync(pin)) throw new Error('Corpus did not run. The vendor/strudel/COMMIT pin is missing.');
  const upstreamCommit = readFileSync(pin, 'utf8').trim();
  if (!/^[0-9a-f]{40}$/.test(upstreamCommit)) throw new Error('Expected the full pinned upstream commit.');

  const cache = join(repository, '.scratch/corpus');
  mkdirSync(cache, { recursive: true });
  const directory = mkdtempSync(join(cache, 'run-'));
  const checkout = join(directory, 'upstream');
  const archive = join(directory, 'upstream.tar');
  const log = join(directory, 'upstream.log');
  mkdirSync(checkout);

  try {
    run(clone, log, 'git', ['archive', upstreamCommit], { stdout: archive });
    run(checkout, log, 'tar', ['-xf', archive]);
    const packageManager: string = JSON.parse(readFileSync(join(checkout, 'package.json'), 'utf8')).packageManager;
    run(checkout, log, 'npm', ['exec', '--yes', `--package=${packageManager}`, '--', 'pnpm', 'install', '--frozen-lockfile', '--ignore-scripts']);
    run(checkout, log, 'npm', ['run', 'jsdoc-json']);

    const suites = ['tunes.test.mjs', 'examples.test.mjs'];
    for (const suite of suites) rmSync(join(checkout, `test/__snapshots__/${suite}.snap`));
    const reportPath = join(directory, 'upstream-tests.json');
    run(checkout, log, './node_modules/.bin/vitest', [
      'run', '--update', '--maxWorkers=1', '--minWorkers=1', '--reporter=json', `--outputFile=${reportPath}`,
      ...suites.map(suite => `test/${suite}`),
    ], { env: {
      ...process.env,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${new URL('./oracle-network.mjs', import.meta.url).href}`]
        .filter(Boolean).join(' '),
      SCOREWEAVE_ORACLE_REQUEST_LOG: join(directory, 'oracle-requests.log'),
    } });
    const report: UpstreamReport = JSON.parse(readFileSync(reportPath, 'utf8'));

    const tunes: Record<string, string> = await import(pathToFileURL(join(checkout, 'website/src/repl/tunes.mjs')).href);
    const cycles = tuneCycles(checkout);
    const tuneInputs = new Map(Object.entries(tunes).map(([name, source]) => [
      `tune: ${name}`, [{ source, cycles: cycles[name] ?? 1 }],
    ]));
    if (tuneInputs.size !== expectedCounts.tunes) throw new Error(`Expected ${expectedCounts.tunes} upstream tunes.`);
    const { docs }: { docs: { name: string; examples?: string[] }[] } = JSON.parse(readFileSync(join(checkout, 'doc.json'), 'utf8'));
    const exampleInputs = new Map<string, { source: string; cycles: number }[]>();
    for (const { name, examples = [] } of docs) {
      for (const [index, source] of examples.entries()) {
        const title = `example "${name}" example index ${index}`;
        exampleInputs.set(title, [...(exampleInputs.get(title) ?? []), { source, cycles: 4 }]);
      }
    }
    const items = [collectSuite(checkout, report, 'tunes', tuneInputs), collectSuite(checkout, report, 'examples', exampleInputs)].flat();
    const corpusPath = join(directory, 'corpus.json');
    writeFileSync(corpusPath, JSON.stringify({ upstreamCommit, items }) + '\n');
    const exceptions = repl ? readCorpusExceptions(upstreamCommit, new Set(items.map(item => item.title)))
      : new Map<string, CorpusException>();
    const replCases = items.filter(item => exceptions.get(item.title)?.kind === 'repl');
    const replEvents = repl && replCases.length
      ? queryUpstreamRepl(checkout, directory, replCases, repl.baseCps, repl.sampleWav) : {};
    return { directory, corpusPath, items, upstreamCommit, exceptions, replEvents };
  } finally {
    rmSync(checkout, { recursive: true, force: true });
    rmSync(archive, { force: true });
  }
}

if (import.meta.main) {
  const { corpusPath } = await generateCorpus();
  console.log(corpusPath);
}
