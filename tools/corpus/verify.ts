import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import type { Hap, Pattern } from '@strudel/core';
import { generateCorpus, type CorpusItem } from './generate';

export { expectedCounts, upstreamClone } from './generate';

export async function loadLearningRuntime() {
  // Match the Node evaluator setup in tests/learning-expressions.spec.ts.
  const resolution = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      return specifier === '@kabelsalat/web'
        ? nextResolve(new URL('index.mjs', resolved.url).href, context)
        : resolved;
    },
  });
  try {
    const { evaluateLearningCode: evaluate } = await import('../../src/staff-band/strudel');
    const core = await import('@strudel/core');
    return { evaluate, core };
  } finally {
    resolution.deregister();
  }
}

type SnapshotPattern = Pattern & {
  sortHapsByPart(): { queryArc(begin: number, end: number): (Hap & { show(compact: boolean): string })[] };
};

type Outcome =
  | { status: 'passed' }
  | { status: 'known-failing'; reason: string; detail: string };

function firstLine(text: string) {
  return text.split('\n', 1)[0].slice(0, 240);
}

function snapshotEvents(pattern: Pattern, { suite, cycles }: CorpusItem) {
  const haps = (pattern as SnapshotPattern).sortHapsByPart().queryArc(0, cycles);
  return haps.map(hap => {
    const text = hap.show(true);
    // Upstream's tune test rounds decimals to 12 places; its doc-example test retains full precision.
    return suite === 'tunes'
      ? text.replace(/-?\d+\.\d+/g, value => Number(value).toFixed(12).replace(/\.?0+$/, '').replace(/\.$/, ''))
      : text;
  });
}

async function compareItem(item: CorpusItem, { core, evaluate }: Awaited<ReturnType<typeof loadLearningRuntime>>): Promise<Outcome> {
  try {
    const evaluation = await evaluate(item.source);
    if (!evaluation.ok) {
      const { error } = evaluation;
      return {
        status: 'known-failing',
        reason: error.functionName ? 'Unsupported function' : `Evaluation error (${error.kind})`,
        detail: `${error.functionName ? `${error.functionName}: ` : ''}${firstLine(error.raw)}`,
      };
    }
    const patterns = evaluation.patterns.map(({ pattern }) => pattern);
    const events = patterns.length ? snapshotEvents(patterns.length === 1 ? patterns[0] : core.stack(...patterns), item) : [];
    const difference = item.events.findIndex((event, index) => event !== events[index]);
    if (events.length === item.events.length && difference === -1) return { status: 'passed' };
    return {
      status: 'known-failing',
      reason: events.length === item.events.length ? 'Event contents differ' : 'Event count differs',
      detail: `Expected ${item.events.length} events, received ${events.length}. First differing event: ${difference < 0 ? item.events.length : difference}.`,
    };
  } catch (error) {
    return { status: 'known-failing', reason: 'Evaluator or query threw', detail: firstLine(String(error)) };
  }
}

function resetRuntime(core: Awaited<ReturnType<typeof loadLearningRuntime>>['core']) {
  // Upstream restores these settings after every test. They do not exist on the older runtime.
  for (const [name, value] of [['useRNG', 'legacy'], ['setDefaultJoin', 'in']]) {
    const reset: unknown = Reflect.get(core, name);
    if (typeof reset === 'function') reset(value);
  }
}

export async function compareCorpus() {
  const { directory, items, upstreamCommit } = await generateCorpus();
  const runtime = await loadLearningRuntime();
  const counts = { tunes: { total: 0, passed: 0, failed: 0 }, examples: { total: 0, passed: 0, failed: 0 } };
  const results: ({ suite: CorpusItem['suite']; title: string; cycles: number } & Outcome)[] = [];
  const fetch = globalThis.fetch;
  try {
    // Upstream's event oracle stubs samples(). Return empty maps so a query never depends on sample downloads.
    globalThis.fetch = async () => Response.json({});
    for (const item of items) {
      const outcome = await compareItem(item, runtime);
      const { suite, title, cycles } = item;
      results.push({ suite, title, cycles, ...outcome });
      const count = counts[suite];
      count.total++;
      if (outcome.status === 'passed') count.passed++;
      else count.failed++;
      resetRuntime(runtime.core);
    }
  } finally {
    globalThis.fetch = fetch;
  }
  const reportPath = join(directory, 'results.json');
  writeFileSync(reportPath, JSON.stringify({ upstreamCommit, counts, results }, null, 2) + '\n');
  console.log(`Corpus: tunes ${counts.tunes.passed}/${counts.tunes.total}, examples ${counts.examples.passed}/${counts.examples.total}, ${counts.tunes.failed + counts.examples.failed} known failures. ${reportPath}`);
  return { counts, reportPath };
}
