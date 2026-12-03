import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    const events = JSON.parse(snapshots[key].trim().replace(/,\s*\]$/, '\n]'));
    if (!Array.isArray(events) || !events.every(event => typeof event === 'string')) {
      throw new Error(`Expected an array of event strings for ${key}.`);
    }
    return { suite, title, source, cycles, events };
  });
}

export async function generateCorpus() {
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
    return { directory, corpusPath, items, upstreamCommit };
  } finally {
    rmSync(checkout, { recursive: true, force: true });
    rmSync(archive, { force: true });
  }
}

if (import.meta.main) {
  const { corpusPath } = await generateCorpus();
  console.log(corpusPath);
}
