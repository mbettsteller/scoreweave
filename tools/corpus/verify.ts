import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Hap, Pattern } from '@strudel/core';
import { defaultCps } from '../../src/staff-band/learning-repl';
import type { LearningEvaluation } from '../../src/staff-band/strudel';
import { corpusSaxWav, installCorpusAudio } from './audio-fixture';
import { generateCorpus, type CorpusException, type CorpusItem } from './generate';

export { expectedCounts, upstreamClone } from './generate';

export async function loadLearningRuntime() {
  const { evaluateLearningCode: evaluate, evaluateLearningCodeAsync: evaluateAsync, learningCodeNeedsAsync: needsAsync } =
    await import('../../src/staff-band/strudel');
  const core = await import('@strudel/core');
  return { evaluate, evaluateAsync, needsAsync, core };
}

type SnapshotHap = Hap & { show(compact: boolean): string };
type SnapshotPattern = Pattern & {
  sortHapsByPart(): { queryArc(begin: number, end: number, controls?: { _cps: number }): SnapshotHap[] };
};
type AnalyzerProjection = ReadonlyMap<string, 'omit' | 1>;

type Outcome =
  | { status: 'passed'; comparison?: 'analyzer routing' }
  | { status: 'excepted'; exception: string; reason: string; detail: string }
  | { status: 'mismatch'; reason: string; detail: string };

function firstLine(text: string) {
  return text.split('\n', 1)[0].slice(0, 240);
}

function analyzerProjection(item: CorpusItem, evaluation: LearningEvaluation): AnalyzerProjection {
  const hasAnalysis = item.events.some(event => / analyze:\S+/.test(event));
  const usesDefault = item.events.some(event => / analyze:1(?= |\])/.test(event));
  const projection = new Map<string, 'omit' | 1>();
  for (const { analysisId, inline, kind, options } of evaluation.visuals) {
    if (!analysisId) continue;
    // The pinned oracle makes _scope and _spectrum pass-throughs. Preserve any analyzer
    // control the oracle does expose, and reconcile only a generated destination ID.
    if (inline && (kind === 'scope' || kind === 'spectrum') && !hasAnalysis) {
      projection.set(analysisId, 'omit');
    } else if (!inline && options.id === undefined && usesDefault) {
      projection.set(analysisId, 1);
    }
  }
  return projection;
}

function snapshotEvent(hap: SnapshotHap, suite: CorpusItem['suite'], projection?: AnalyzerProjection) {
  const value = hap.value;
  if (value !== null && typeof value === 'object' && 'analyze' in value && typeof value.analyze === 'string') {
    const projected = projection?.get(value.analyze);
    if (projected !== undefined) {
      hap = hap.withValue(controls => {
        const projectedControls = { ...controls };
        if (projected === 'omit') delete projectedControls.analyze;
        else projectedControls.analyze = projected;
        return projectedControls;
      }) as SnapshotHap;
    }
  }
  const text = hap.show(true);
  // Upstream's tune test rounds decimals to 12 places; its doc-example test retains full precision.
  return suite === 'tunes'
    ? text.replace(/-?\d+\.\d+/g, value => Number(value).toFixed(12).replace(/\.?0+$/, '').replace(/\.$/, ''))
    : text;
}

function equalEvents(actual: string[], expected: string[]) {
  return actual.length === expected.length && actual.every((event, index) => event === expected[index]);
}

async function compareItem(
  item: CorpusItem,
  runtime: Awaited<ReturnType<typeof loadLearningRuntime>>,
  exception?: CorpusException,
  replEvents?: string[],
): Promise<Outcome> {
  try {
    const { evaluate, evaluateAsync, needsAsync, core } = runtime;
    const evaluation = needsAsync(item.source) ? await evaluateAsync(item.source) : evaluate(item.source);
    if (!evaluation.ok) {
      const { error } = evaluation;
      return {
        status: 'mismatch',
        reason: error.functionName ? 'Unsupported function' : `Evaluation error (${error.kind})`,
        detail: `${error.functionName ? `${error.functionName}: ` : ''}${firstLine(error.raw)}`,
      };
    }
    const patterns = evaluation.patterns.map(({ pattern }) => pattern);
    const pattern = (patterns.length === 1 ? patterns[0] : core.stack(...patterns)) as SnapshotPattern;
    const sorted = patterns.length ? pattern.sortHapsByPart() : undefined;
    // The pinned snapshots query cycle arcs without a transport clock.
    const haps = sorted?.queryArc(0, item.cycles) ?? [];
    const events = haps.map(hap => snapshotEvent(hap, item.suite));
    if (equalEvents(events, item.events)) return { status: 'passed' };
    const projection = analyzerProjection(item, evaluation);
    if (projection.size && equalEvents(haps.map(hap => snapshotEvent(hap, item.suite, projection)), item.events)) {
      return { status: 'passed', comparison: 'analyzer routing' };
    }
    const warnings = evaluation.warnings ?? [];
    const diagnostics = warnings.map(warning => firstLine(warning.raw));
    if (exception?.kind === 'hardware' && !events.length && warnings.every(warning => warning.kind === 'external')
        && equalEvents(diagnostics, exception.warnings.map(name => `${name} works on strudel.cc only.`))) {
      return { status: 'excepted', exception: exception.id, reason: exception.reason, detail: diagnostics.join(' ') };
    }
    if (exception?.kind === 'repl' && !warnings.length && replEvents) {
      // Re-query with the evaluated transport tempo, just as the real REPL oracle does.
      const playbackEvents = sorted?.queryArc(0, item.cycles, { _cps: evaluation.cps })
        .map(hap => snapshotEvent(hap, item.suite)) ?? [];
      if (equalEvents(playbackEvents, replEvents)) {
        return {
          status: 'excepted', exception: exception.id, reason: exception.reason,
          detail: `All ${playbackEvents.length} events match the upstream REPL.`,
        };
      }
    }
    if (warnings.some(warning => warning.kind === 'external')) {
      return {
        status: 'mismatch', reason: 'Unmatched hardware or service', detail: `${events.length} events. ${diagnostics.join(' ')}`,
      };
    }
    const difference = item.events.findIndex((event, index) => event !== events[index]);
    return {
      status: 'mismatch',
      reason: events.length === item.events.length ? 'Event contents differ' : 'Event count differs',
      detail: `Expected ${item.events.length} events, received ${events.length}. First differing event: ${difference < 0 ? item.events.length : difference}.`
        + (replEvents ? ` The result also differed from the upstream REPL (${replEvents.length} events).` : ''),
    };
  } catch (error) {
    return { status: 'mismatch', reason: 'Evaluator or query threw', detail: firstLine(String(error)) };
  }
}

function resetRuntime(core: Awaited<ReturnType<typeof loadLearningRuntime>>['core']) {
  // Match upstream's afterEach.
  Reflect.get(core, 'useRNG')('legacy');
  core.setDefaultJoin('in');
}

export async function compareCorpus() {
  const { directory, items, upstreamCommit, exceptions, replEvents } = await generateCorpus({ baseCps: defaultCps, sampleWav: new Uint8Array(await corpusSaxWav.arrayBuffer()) });
  const runtime = await loadLearningRuntime();
  const counts = {
    tunes: { total: 0, passed: 0, excepted: 0, failed: 0 },
    examples: { total: 0, passed: 0, excepted: 0, failed: 0 },
  };
  const results: ({ suite: CorpusItem['suite']; title: string; cycles: number } & Outcome)[] = [];
  const restore = installCorpusAudio();
  try {
    for (const item of items) {
      const outcome = await compareItem(item, runtime, exceptions.get(item.title), replEvents[item.title]);
      const { suite, title, cycles } = item;
      results.push({ suite, title, cycles, ...outcome });
      const count = counts[suite];
      count.total++;
      if (outcome.status === 'passed') count.passed++;
      else if (outcome.status === 'excepted') count.excepted++;
      else count.failed++;
      resetRuntime(runtime.core);
    }
  } finally {
    restore();
  }
  const reportPath = join(directory, 'results.json');
  writeFileSync(reportPath, JSON.stringify({ upstreamCommit, counts, results }, null, 2) + '\n');
  console.log(`Corpus: tunes ${counts.tunes.passed}/${counts.tunes.total}, examples ${counts.examples.passed}/${counts.examples.total}, ${counts.tunes.excepted + counts.examples.excepted} documented exceptions, ${counts.tunes.failed + counts.examples.failed} unexpected mismatches. ${reportPath}`);
  return { counts, reportPath };
}
