import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { compareCorpus, expectedCounts, loadLearningRuntime, upstreamClone } from '../tools/corpus/verify';

const realLinks: { name: string; url: string }[] = JSON.parse(readFileSync(new URL('./fixtures/real-links.json', import.meta.url), 'utf8'));

test('shared links produce events through the learning evaluator', async () => {
  const { evaluate } = await loadLearningRuntime();
  for (const { name, url } of realLinks) {
    const link = new URL(url);
    expect(link.origin, name).toBe('https://strudel.cc');
    const source = Buffer.from(decodeURIComponent(link.hash.slice(1)), 'base64').toString('utf8');
    const result = await evaluate(source);
    if (!result.ok) throw new Error(`${name}: ${result.error.raw}`);
    const events = result.patterns.flatMap(({ pattern }) => pattern.queryArc(0, 1, { _cps: result.cps }));
    expect(events.filter(event => event.hasOnset()), name).not.toHaveLength(0);
  }
});

test('records event parity for each pinned upstream tune and documentation example', async ({}, testInfo) => {
  test.skip(!upstreamClone(), 'The local upstream checkout is absent. The release gate requires it.');
  test.setTimeout(360_000);
  const result = await compareCorpus();
  expect(result.counts.tunes.total).toBe(expectedCounts.tunes);
  expect(result.counts.examples.total).toBe(expectedCounts.examples);
  const knownFailures = result.counts.tunes.failed + result.counts.examples.failed;
  testInfo.annotations.push({ type: 'known failures', description: String(knownFailures) });
  await testInfo.attach('corpus results', { path: result.reportPath, contentType: 'application/json' });
});
