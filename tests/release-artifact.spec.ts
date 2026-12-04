import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { excludedDspDigests, excludedDspMarkers } from './dsp-exclusion-data';
import { compareCorpus, loadLearningRuntime } from '../tools/corpus/verify';

const excludedPrograms = [
  {
    name: 'Kabelsalat sample generator',
    marker: /registerProcessor\(\s*["']sample-generator["']/,
    digest: '11afb4538fa72011731a7b60aa6bd786c5471f951666f70ad55c9a2ecd287364',
  },
  {
    name: 'Kabelsalat recorder',
    marker: /registerProcessor\(\s*["']recorder["']/,
    digest: '4a96a4ec79cdf8cb814fa538d685c436baa31e034dff0462c83e19cb60733108',
  },
  {
    name: 'Strudel REPL clock worker',
    marker: /BroadcastChannel\(\s*["']strudeltick["']/,
    digest: 'effd682665d000035c72c378e9b6338ab996c0a13d847910caaaef0fec20984a',
  },
];

test('the served JavaScript includes the audio processor and excludes unused worklets, NoiseCraft-derived DSP and clock', async ({ page, request }) => {
  const scripts = new Set<string>();
  page.on('request', asset => {
    if (asset.resourceType() === 'script') scripts.add(asset.url());
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  expect(scripts.size).toBeGreaterThan(0);

  const inventory = await request.get('/release-javascript.json');
  await expect(inventory).toBeOK();
  expect(inventory.headers()['content-type']).toContain('application/json');
  const paths: string[] = await inventory.json();
  expect(Array.isArray(paths)).toBe(true);
  for (const path of paths) {
    expect(path).toMatch(/^\/(?!\/).+\.(?:js|mjs|cjs)$/i);
  }
  for (const script of scripts) {
    expect(new URL(script).origin).toBe(new URL(page.url()).origin);
    expect(paths).toContain(new URL(script).pathname);
  }

  const sources: string[] = [];
  const digests: string[] = [];
  const binaryDigests: string[] = [];
  let foundVoiceWorklet = false;
  for (const path of paths) {
    const asset = await request.get(path);
    await expect(asset).toBeOK();
    expect(asset.headers()['content-type'], path).toMatch(/javascript|ecmascript/i);
    const bytes = await asset.body();
    const source = bytes.toString('utf8');
    sources.push(source);
    digests.push(createHash('sha256').update(bytes).digest('hex'));
    if (/\/voice-capture\.worklet-[^/]+\.js$/.test(path)) {
      expect(source).toMatch(/registerProcessor\(\s*["']voice-capture["']/);
      foundVoiceWorklet = true;
    }
    for (const match of source.matchAll(/data:application\/wasm;base64,([A-Za-z0-9+/=]+)/gi)) {
      const decoded = Buffer.from(match[1], 'base64');
      binaryDigests.push(createHash('sha256').update(decoded).digest('hex'));
      sources.push(decoded.toString('latin1'));
    }
    const inlineJavaScript = /data:(?:application|text)\/javascript(?:;charset=[^;,]+)?;base64,([A-Za-z0-9+/=]+)/gi;
    for (const match of source.matchAll(inlineJavaScript)) {
      const decoded = Buffer.from(match[1], 'base64');
      digests.push(createHash('sha256').update(decoded).digest('hex'));
      sources.push(decoded.toString('utf8'));
    }
  }
  expect(foundVoiceWorklet, 'external Voice Sound capture worklet').toBe(true);

  for (const { name, marker, digest } of excludedPrograms) {
    expect.soft(sources.some(source => marker.test(source)), name + ' marker').toBe(false);
    expect.soft(digests, name + ' digest').not.toContain(digest);
  }
  expect(sources.some(source => /registerProcessor\(\s*["']envelope-processor["']/.test(source))).toBe(true);
  for (const { name, marker } of excludedDspMarkers) {
    expect.soft(sources.some(source => marker.test(source)), name).toBe(false);
  }
  for (const [name, digest] of Object.entries(excludedDspDigests)) {
    expect.soft([...digests, ...binaryDigests], name).not.toContain(digest);
  }
  expect(sources.some(source => /requestMIDIAccess\(|navigator\.serial\b/.test(source))).toBe(false);
});

test('the playtest page and robots.txt ask crawlers to stay away', async ({ page, request }) => {
  await page.goto('/');
  const directives = await page.locator('head meta[name="robots" i]').evaluateAll(
    tags => tags.flatMap(tag => (tag.getAttribute('content') ?? '').toLowerCase().split(/[\s,]+/)),
  );
  expect.soft(directives).toEqual(expect.arrayContaining(['noindex', 'nofollow']));

  const robots = await request.get('/robots.txt');
  await expect(robots).toBeOK();
  expect((await robots.text()).trim().split(/\r?\n/)).toEqual(['User-agent: *', 'Disallow: /']);
});

test('the credits link serves the Loom font licenses', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Licenses and credits' }).click();
  await expect(page.getByRole('heading', { name: 'Licenses and credits' })).toBeVisible();

  for (const font of ['Bricolage Grotesque', 'Figtree', 'JetBrains Mono']) {
    const link = page.getByRole('link', { name: font + ' OFL 1.1' });
    await expect(link).toBeVisible();
    const relative = await link.getAttribute('href');
    expect(relative).toBeTruthy();
    const license = await request.get(new URL(relative!, page.url()).href);
    await expect(license).toBeOK();
    expect(await license.text()).toContain('SIL OPEN FONT LICENSE');
  }

  await expect(page.getByRole('link', { name: /barlow/i })).toHaveCount(0);
  await expect(page.getByText('Backstage microphone artwork', { exact: false })).toHaveCount(0);
});

test('the credits page serves the bundled music dependency notices', async ({ page, request }) => {
  await page.goto('/notices/index.html');
  const link = page.getByRole('link', { name: 'Bundled music dependency notices' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'bundled-music-dependencies.txt');
  const response = await request.get(new URL('bundled-music-dependencies.txt', page.url()).href);
  await expect(response).toBeOK();
  const notices = await response.text();
  for (const credit of ['web-tree-sitter', 'tree-sitter-haskell', 'SoundFont2', 'Peggy', 'sfumato', 'chord-voicings']) {
    expect(notices).toContain(credit);
  }
  expect(notices).toContain('Permission is hereby granted');
  expect(notices).toContain('Permission to use, copy, modify, and/or distribute');
});

test('the release passes a fresh pinned upstream conformance run', async ({}, testInfo) => {
  test.skip(process.env.SCOREWEAVE_REQUIRE_CORPUS !== '1', 'Enabled for release verification.');
  test.setTimeout(420_000);
  const { counts, reportPath } = await compareCorpus();
  await testInfo.attach('corpus results', { path: reportPath, contentType: 'application/json' });
  expect(counts.tunes.failed + counts.examples.failed, `See ${reportPath} for unexpected corpus mismatches`).toBe(0);
});

test('external OSC, MIDI and Csound lines leave a separate local sound playable', async () => {
  const { evaluate, evaluateAsync, needsAsync } = await loadLearningRuntime();
  for (const { external, diagnostics } of [
    { external: '$: note("c4").osc()', diagnostics: ['osc'] },
    { external: 'const cc = await midin("keyboard")\n$: note("c4").lpf(cc(0))', diagnostics: ['midin', 'midin'] },
    { external: '$: note("c4").csound("1")', diagnostics: ['csound'] },
  ]) {
    const source = `${external}\n$: s("hh")`;
    const result = needsAsync(source) ? await evaluateAsync(source) : evaluate(source);
    if (!result.ok) throw new Error(result.error.raw);
    expect(result.warnings?.map(warning => warning.raw), external).toEqual(
      diagnostics.map(name => `${name} works on strudel.cc only.`),
    );
    expect(result.patterns.flatMap(({ pattern }) => pattern.queryArc(0, 1).map(hap => hap.value)), external).toEqual([{ s: 'hh' }]);
  }
});
