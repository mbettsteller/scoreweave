import { installCorpusAudio } from '../tools/corpus/audio-fixture';
import { expect, test } from '@playwright/test';
import { compareCorpus, expectedCounts, loadLearningRuntime, upstreamClone } from '../tools/corpus/verify';

test('records event parity for each pinned upstream tune and documentation example', async ({}, testInfo) => {
  test.skip(!upstreamClone(), 'The local upstream checkout is absent. The release gate requires it.');
  test.setTimeout(360_000);
  const result = await compareCorpus();
  expect(result.counts.tunes.total).toBe(expectedCounts.tunes);
  expect(result.counts.examples.total).toBe(expectedCounts.examples);
  const mismatches = result.counts.tunes.failed + result.counts.examples.failed;
  testInfo.annotations.push({ type: 'mismatches', description: String(mismatches) });
  await testInfo.attach('corpus results', { path: result.reportPath, contentType: 'application/json' });
});


test('loads the fixture map and resolves the sound duration without an audio device', async () => {
  const { evaluateAsync } = await loadLearningRuntime();
  const restore = installCorpusAudio();
  try {
    const result = await evaluateAsync(`
samples('github:tidalcycles/dirt-samples')
const duration = await getDuration('sax')
s('sax').cps(1 / duration)
`);
    if (!result.ok) throw new Error(result.error.raw);
    expect(result.patterns[0].pattern.queryArc(0, 1)[0].value).toMatchObject({ s: 'sax', cps: 1 });
  } finally {
    restore();
  }
});
