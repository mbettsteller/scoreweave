import { expect, test, type Page } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { pcmWav } from '../src/wav';
import { gotoLearningEditor } from './navigation';
import { expectSilentOutput, observeOutput } from './web-audio';

const cdn = '/sounds/strudel.b-cdn.net';
const github = '/sounds/raw.githubusercontent.com';
const shabda = '/sounds/shabda.ndre.gr';
const fonts = '/sounds/felixroos.github.io/webaudiofontdata/sound/';
const exampleOrigin = 'https://example.org';

const reconnectTest = test.extend<{ mockConnectivity: void }>({
  mockConnectivity: [async ({ page }, use) => {
    // The sample routes below simulate transport failure. Keep the online signal
    // independent of the container's actual network interfaces.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    });
    await use();
  }, { auto: true }],
});

async function setFixtureOnline(page: Page, online: boolean) {
  await page.evaluate(online => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  }, online);
}

const sampleRate = 44100;
const frames = Float32Array.from({ length: 8192 }, (_, index) => 0.18 * Math.sin(2 * Math.PI * 440 * index / sampleRate));
const fixtureWave = Buffer.from(await pcmWav(frames, sampleRate).arrayBuffer());
const shortWave = Buffer.from(await pcmWav(frames.subarray(0, 4096), sampleRate).arrayBuffer());
const maps: Record<string, unknown> = {
  [`${cdn}/piano.json`]: { piano: { A4: 'piano.wav' } },
  [`${cdn}/vcsl.json`]: { bell_vcsl: { A4: 'bell%20A4.wav' }, cold_sample: 'cold.wav', offline_sample: 'offline.wav' },
  [`${cdn}/tidal-drum-machines.json`]: { RolandTR909_bd: 'RolandTR909/kick.wav' },
  [`${cdn}/tidal-drum-machines-alias.json`]: { RolandTR909: ['tr909'] },
  [`${cdn}/uzu-drumkit.json`]: { bd: 'kick.wav' },
  [`${cdn}/uzu-wavetables.json`]: { wt_test: 'table.wav' },
  [`${cdn}/mridangam.json`]: { mridangam: 'mridangam.wav' },
  [`${github}/tidalcycles/dirt-samples/main/strudel.json`]: {
    _base: 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/',
    git_drum: ['drums/test.wav', 'drums/short.wav'],
  },
  [`${shabda}/breath.json`]: {
    shabda_breath: 'https://shabda.ndre.gr/audio/breath.wav',
  },
};

async function mockSoundRoute(page: Page, baseURL: string, beforeSample?: (path: string) => Promise<void> | void) {
  const origin = new URL(baseURL).origin;
  const requests: string[] = [];
  const external: string[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.origin !== origin) {
      external.push(url.href);
      if (url.origin === exampleOrigin && path === '/x.json') {
        return route.fulfill({ json: { outside_drum: 'one.wav' }, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      if (url.origin === exampleOrigin && path === '/one.wav') {
        return route.fulfill({ body: fixtureWave, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      return route.abort();
    }
    if (!path.startsWith('/sounds/')) return route.continue();
    requests.push(path);
    if (Object.hasOwn(maps, path)) return route.fulfill({ json: maps[path] });
    if (path.startsWith(fonts) && path.endsWith('.js')) {
      const preset = { zones: [{ keyRangeLow: 0, keyRangeHigh: 127, originalPitch: 6900, coarseTune: 0,
        fineTune: 0, loopStart: 0, loopEnd: 0, file: fixtureWave.toString('base64') }] };
      return route.fulfill({ body: `var fixture=${JSON.stringify(preset)}`, contentType: 'application/octet-stream' });
    }
    if (path.endsWith('.wav')) {
      await beforeSample?.(path);
      return route.fulfill({ body: path.endsWith('/short.wav') ? shortWave : fixtureWave, contentType: 'audio/wav' });
    }
    return route.fulfill({ status: 404 });
  });
  return { requests, external };
}

async function enterCode(page: Page, editor: Awaited<ReturnType<typeof gotoLearningEditor>>, code: string) {
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText(code);
}

function expectOutput(page: Page, timeout = 3500) {
  return expect.poll(() => page.evaluate(() => window.outputLevel!()), { timeout, intervals: [20, 40] })
    .toBeGreaterThan(0.005);
}

test('loads only default maps at startup and plays the requested browser sounds from our origin', async ({ page, baseURL }) => {
  await observeOutput(page);
  const { requests, external } = await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  const play = editor.getByRole('button', { name: /^(Play|Abspielen)$/ });
  await expect(play).toBeEnabled();
  await expect.poll(() => requests).toEqual(expect.arrayContaining(Object.keys(maps).filter(path => path.startsWith(cdn))));
  expect(requests.every(path => path.endsWith('.json'))).toBe(true);

  for (const [part, path] of [
    ['s("sbd!4")', undefined],
    ['note("a4").s("z_sawtooth")', undefined],
    ['s("bd").bank("RolandTR909")', `${cdn}/tidal-drum-machines/machines/RolandTR909/kick.wav`],
    ['s("bd")', `${cdn}/uzu-drumkit/kick.wav`],
    ['note("a4").s("gm_piano")', fonts],
    ['note("a4").s("bell_vcsl")', `${cdn}/VCSL/bell%20A4.wav`],
    ['s("casio")', `${cdn}/Dirt-Samples/casio/high.wav`],
    ['s("mridangam")', `${cdn}/mrid/mridangam.wav`],
    ['note("a4").s("wt_test")', `${cdn}/uzu-wavetables/table.wav`],
    ['note("a4").s("piano")', `${cdn}/piano/piano.wav`],
  ] as const) {
    await test.step(part, async () => {
      const cursor = requests.length;
      await enterCode(page, editor, `setcpm(120)\n$: ${part}`);
      await play.click();
      await expectOutput(page);
      if (path) expect(requests.slice(cursor).some(request => request.startsWith(path))).toBe(true);
      else expect(requests.length).toBe(cursor);
      await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
      await expectSilentOutput(page, 40);
    });
  }
  expect(external).toEqual([]);
});

test('a late sample has a line hint and plays as soon as it arrives', async ({ page, baseURL }) => {
  await observeOutput(page);
  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  await mockSoundRoute(page, baseURL!, path => { if (path.endsWith('/cold.wav')) return held; });
  const editor = await gotoLearningEditor(page);
  await enterCode(page, editor, 'setcpm(30)\n$: s("cold_sample")');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  const loading = editor.getByRole('status').filter({ hasText: /Line 2: Loading sound|Zeile 2: Klang .*wird geladen/ });
  try {
    await expect(loading).toContainText('cold_sample');
    await expectSilentOutput(page, 180);
  } finally {
    deliver();
  }
  await expectOutput(page, 1000);
  await expect(loading).toHaveCount(0);
});

test('plays the bundled Mission sound while a default map is still pending', async ({ page, baseURL }) => {
  await observeOutput(page);
  await mockSoundRoute(page, baseURL!);
  let releaseMap!: () => void;
  const heldMap = new Promise<void>(resolve => { releaseMap = resolve; });
  await page.route(`**${cdn}/piano.json`, async route => {
    await heldMap;
    await route.fallback();
  });
  try {
    const map = page.waitForRequest(`**${cdn}/piano.json`);
    const editor = await gotoLearningEditor(page);
    await map;
    await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click({ timeout: 2500 });
    await expectOutput(page);
  } finally {
    releaseMap();
  }
});

test('a bank alias can complete the drum Mission', async ({ page, baseURL }) => {
  await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  const drum = editor.getByRole('button', { name: /^Mission 3(?:[.,:]|$)/ });
  await drum.click();
  await enterCode(page, editor, 'setcpm(120)\n$: note("c4 e4").s("marimba")\n$: s("bd").bank("tr909")');
  await expect(drum).toHaveAccessibleName(/complete|geschafft/i);
});

test('loads GitHub and Shabda maps asynchronously through our origin', async ({ page, baseURL }) => {
  await observeOutput(page);
  const { requests, external } = await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  for (const [source, sound, map, sample] of [
    ['github:tidalcycles/dirt-samples', 'git_drum', `${github}/tidalcycles/dirt-samples/main/strudel.json`,
      `${github}/tidalcycles/Dirt-Samples/master/drums/test.wav`],
    ['shabda:breath', 'shabda_breath', `${shabda}/breath.json`, `${shabda}/audio/breath.wav`],
  ] as const) {
    await enterCode(page, editor, `setcpm(120)\nsamples('${source}')\n$: s("${sound}")`);
    await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
    await expect.poll(() => requests).toEqual(expect.arrayContaining([map, sample]));
    await expectOutput(page);
    await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
    await expectSilentOutput(page, 40);
  }
  expect(external).toEqual([]);
});

test('plays a learner-supplied external sample and identifies its host', async ({ page, baseURL }) => {
  await observeOutput(page);
  const { external } = await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  await enterCode(page, editor, `setcpm(120)\nsamples('https://example.org/x.json')\n$: s("outside_drum")`);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expectOutput(page);
  await expect(editor.getByRole('status').filter({ hasText: /outside address|externen Adresse/ })).toContainText('example.org');
  expect(external).toEqual([`${exampleOrigin}/x.json`, `${exampleOrigin}/one.wav`]);
});

reconnectTest('shows an offline hint for an outside sound map and retries the current code on reconnect', async ({ page, baseURL }) => {
  await observeOutput(page);
  const { external } = await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  const mapUrl = `${exampleOrigin}/x.json`;
  await page.route(mapUrl, route => route.abort());
  await setFixtureOnline(page, false);
  await enterCode(page, editor, `setcpm(120)\nsamples('${mapUrl}')\n$: s("outside_drum")`);
  const hint = editor.getByRole('status').filter({ hasText: /Line 2:.*connect.*internet|Zeile 2:.*Internetverbindung/i });
  await expect(hint).toBeVisible();
  await page.unroute(mapUrl);
  await setFixtureOnline(page, true);
  await expect.poll(() => external).toContain(mapUrl);
  await expect(hint).toHaveCount(0);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => external).toContain(`${exampleOrigin}/one.wav`);
  await expectOutput(page);
});

reconnectTest('reports an offline miss for an outside audio file without a service worker message', async ({ page, baseURL }) => {
  await observeOutput(page);
  await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  const map = page.waitForResponse(`${exampleOrigin}/x.json`);
  await enterCode(page, editor, `setcpm(120)\nsamples('${exampleOrigin}/x.json')\n$: s("outside_drum")`);
  await (await map).finished();
  await expect(editor.getByRole('status').filter({ hasText: /outside address|externen Adresse/ })).toContainText('example.org');

  const audioFile = `${exampleOrigin}/one.wav`;
  await page.route(audioFile, route => route.abort());
  await setFixtureOnline(page, false);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  const hint = editor.getByRole('status').filter({ hasText: /Line 3: Connect to the internet|Zeile 3: Stelle einmal/ });
  await expect(hint).toContainText('outside_drum');

  await page.unroute(audioFile);
  await setFixtureOnline(page, true);
  await expectOutput(page);
  await expect(hint).toHaveCount(0);
});

reconnectTest('explains why a never-loaded sample needs a connection', async ({ page, baseURL }) => {
  await observeOutput(page);
  await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  const play = editor.getByRole('button', { name: /^(Play|Abspielen)$/ });
  await expect(play).toBeEnabled();
  await page.route('**/offline.wav', route => route.abort());
  await setFixtureOnline(page, false);
  await enterCode(page, editor, 'setcpm(120)\n$: s("offline_sample")');
  await play.click();
  await expect(editor.getByRole('status').filter({ hasText: /Connect to the internet once|einmal eine Internetverbindung/ }))
    .toContainText('offline_sample');
  await expectSilentOutput(page, 200);
  await page.unroute('**/offline.wav');
  await setFixtureOnline(page, true);
  await expectOutput(page);
});

reconnectTest('uses the service worker network-miss message for the affected line', async ({ page, baseURL }) => {
  await observeOutput(page);
  await mockSoundRoute(page, baseURL!);
  await page.route('**/offline.wav', async route => {
    await page.evaluate(url => {
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {
        data: { type: 'scoreweave:sound-needs-network', url },
      }));
    }, route.request().url());
    await route.abort();
  });
  const editor = await gotoLearningEditor(page);
  await enterCode(page, editor, 'setcpm(120)\n$: s("offline_sample")');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  await expect(editor.getByRole('status').filter({ hasText: /Line 2: Connect to the internet|Zeile 2: Stelle einmal/ }))
    .toContainText('offline_sample');
});

test('plays a sawtooth bass and the synthesized kick in the same tune', async ({ page, baseURL }) => {
  await observeOutput(page);
  await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  await enterCode(page, editor,
    'setcpm(60)\n$: s("sbd ~").orbit(1)\n$bass: note("~ a3").s("sawtooth").lpf(200).lpenv(1.104).distort("2.2:.3").orbit(2)');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevel!()), { intervals: [20, 40] }).toBeGreaterThan(0.35);
  await expect.poll(() => page.evaluate(() => {
    const pitch = window.outputPitch!(-50);
    return pitch > 210 && pitch < 230;
  }), { intervals: [20, 40] }).toBe(true);
});

test('piano applies the website sound, envelope, and pitch-dependent pan', () => {
  const result = evaluateLearningCode('$: note("c4 c8").pan(0.5).piano()');
  if (!result.ok) throw new Error(result.error.raw);
  const values = result.patterns[0].pattern.queryArc(0, 1).map(event => event.value);
  expect(values).toEqual([
    expect.objectContaining({ note: 'c4', s: 'piano', clip: 1, release: 0.1, pan: 0.2638888888888889 }),
    expect.objectContaining({ note: 'c8', s: 'piano', clip: 1, release: 0.1, pan: 0.375 }),
  ]);
});

test('getDuration measures the selected variant in an asynchronously loaded sample map', async ({ page, baseURL }) => {
  await observeOutput(page);
  const { requests, external } = await mockSoundRoute(page, baseURL!);
  const editor = await gotoLearningEditor(page);
  await enterCode(page, editor, `setcpm(120)
samples('github:tidalcycles/dirt-samples')
const duration = await getDuration('GIT_DRUM', 1)
if (Math.abs(duration - ${4096 / sampleRate}) > 0.001) throw new Error('Wrong sample duration')
$: s("git_drum:1")`);
  const sample = `${github}/tidalcycles/Dirt-Samples/master/drums/short.wav`;
  await expect.poll(() => requests).toContain(sample);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expectOutput(page);
  expect(requests.filter(path => path.startsWith(`${github}/tidalcycles/Dirt-Samples/`))).toEqual([sample]);
  expect(external).toEqual([]);
});
