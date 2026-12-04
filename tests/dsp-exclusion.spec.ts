import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { excludedDspDigests, excludedDspMarkers } from './dsp-exclusion-data';

function* files(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

test('the vendor tree holds no NoiseCraft-derived DSP', () => {
  let scanned = 0;
  for (const path of files('vendor/strudel')) {
    if (!/\.(?:m?js|json|md)$/.test(path)) continue;
    scanned++;
    const source = readFileSync(path, 'utf8');
    const texts = [source];
    const digests = [createHash('sha256').update(source).digest('hex')];
    for (const match of source.matchAll(/data:[a-z/+-]+(?:;charset=[^;,]+)?;base64,([A-Za-z0-9+/=]+)/gi)) {
      const decoded = Buffer.from(match[1], 'base64');
      digests.push(createHash('sha256').update(decoded).digest('hex'));
      texts.push(decoded.toString('latin1'));
    }
    for (const [name, digest] of Object.entries(excludedDspDigests)) {
      expect.soft(digests, `${path}: ${name}`).not.toContain(digest);
    }
    for (const { name, marker } of excludedDspMarkers) {
      expect.soft(texts.some(text => marker.test(text)), `${path}: ${name}`).toBe(false);
    }
  }
  expect(scanned).toBeGreaterThan(10);
});

test('code that uses strudel.cc dough() shows a plain message and plays nothing', () => {
  for (const [source, names] of [
    ['$: note("c4").dough()', ['dough']],
    ['await initDough()', ['initDough']],
  ] as const) {
    const result = evaluateLearningCode(source);
    if (!result.ok) throw new Error(result.error.raw);
    expect(result.warnings?.map(warning => [warning.kind, warning.functionName]), source)
      .toEqual(names.map(name => ['external', name]));
    expect(result.patterns, source).toEqual([]);
  }
  const result = evaluateLearningCode('$: note("c4").dough()\n$: s("hh")');
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.patterns.map(({ sounds }) => sounds)).toEqual([['hh']]);
});

test('K() evaluates to worklet events without a warning', () => {
  const result = evaluateLearningCode('$: note("c4").K(() => {\n  saw(n(sFreq)).out()\n})');
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.warnings ?? []).toEqual([]);
  expect(result.patterns).toHaveLength(1);
});
