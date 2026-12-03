import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { loadLearningRuntime } from '../tools/corpus/verify';

type SharedLink = {
  name: string;
  url: string;
  expectedLines: { line: number; sound: string; onsets?: number }[];
  slider?: number;
};
const links: SharedLink[] = JSON.parse(readFileSync(new URL('./fixtures/real-links.json', import.meta.url), 'utf8'));

for (const { name, url, expectedLines, slider } of links) {
  test(`${name} produces the expected lines from its shared URL`, async () => {
    const { evaluate, core } = await loadLearningRuntime();
    const link = new URL(url);
    expect(link.origin).toBe('https://strudel.cc');
    const hash2code = Reflect.get(core, 'hash2code') as (hash: string) => string;
    const result = evaluate(hash2code(link.hash.slice(1)));
    if (!result.ok) throw new Error(result.error.raw);
    expect(result.patterns.map(({ line }) => line)).toEqual(expectedLines.map(({ line }) => line));
    for (const expected of expectedLines) {
      const track = result.patterns.find(({ line }) => line === expected.line)!;
      expect(track.sounds).toEqual([expected.sound]);
      const events = track.pattern.queryArc(0, 1, { _cps: result.cps }).filter(event => event.hasOnset());
      if (expected.onsets !== undefined) expect(events).toHaveLength(expected.onsets);
      else expect(events.length).toBeGreaterThan(0);
    }
    if (slider !== undefined) expect(result.sliders.map(slider => slider.value)).toEqual([slider]);
  });
}
