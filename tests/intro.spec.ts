import { expect, test, type Page } from '@playwright/test';
import { firstVisitKey, seenIntroState } from './first-visit';
import { expectReadableText, expectTouchTargets } from './loom-assertions';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

// These tests meet the Intro, so they start as a first-time learner.
test.use({ storageState: { cookies: [], origins: [] } });

const melodyLine = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const wholeCode = `setcpm(112/4)\n\n${melodyLine}`;
const english = /^(Go)$/;
const record = /^(Record my voice|Meine Stimme aufnehmen)$/;

declare global {
  interface Window {
    introOnsets: number[];
    introOutputBeat: number;
    firstSounding?: string;
  }
}

function intro(page: Page) {
  return page.getByRole('region', { name: /^(Code makes music|Code macht Musik)$/ });
}

async function codeText(page: Page) {
  return (await intro(page).locator('.cm-line').allTextContents()).join('\n');
}

async function controlOutputClock(page: Page) {
  await page.addInitScript(() => {
    window.introOnsets = [];
    window.introOutputBeat = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.buffer && when > 0) window.introOnsets.push(when);
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      const first = window.introOnsets[0];
      const limit = first === undefined ? 0 : first + window.introOutputBeat * 60 / 112;
      return { contextTime: Math.max(0, Math.min(this.currentTime - 0.1, limit)), performanceTime: performance.now() };
    };
  });
}

async function expectBackstageSilent(page: Page) {
  const backstage = page.getByRole('region', { name: /^(Give the beat a voice\.|Gib dem Beat eine Stimme\.)$/ });
  await expect(backstage).toBeVisible();
  await expect(intro(page)).toBeHidden();
  await expect(page.getByRole('button', { name: record })).toBeFocused();
  await expectSilentOutput(page, 300);
}

async function seenFlag(page: Page) {
  return page.evaluate(key => localStorage.getItem(key), firstVisitKey);
}

test('shows the Intro with Go and Skip on a first visit and sounds nothing before Go', async ({ page }) => {
  await observeOutput(page);
  await page.goto('/');
  await expect(intro(page)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Code makes music' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeHidden();
  expect(await codeText(page)).toBe('setcpm(112/4)');
  await expectSilentOutput(page, 700);
  expect(await seenFlag(page)).toBeNull();
});

test('types the melody, joins it on a measure and plays it to the end of the Intro', async ({ page }) => {
  test.setTimeout(75_000);
  await observeOutput(page);
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const lit = document.querySelector('.learning-code-sounding');
      if (lit && window.firstSounding === undefined) window.firstSounding = lit.textContent ?? '';
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await page.goto('/');
  const lines = intro(page).locator('.cm-line');
  await page.getByRole('button', { name: english }).click();
  await expect(page.getByRole('button', { name: english })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'The melody' })).toBeVisible();

  // The line types letter by letter: a half-typed line shows before the whole one.
  await expect.poll(async () => (await codeText(page)).length, { intervals: [30] }).toBeGreaterThan('setcpm(112/4)\n\n$: no'.length);
  const partial = await codeText(page);
  expect(partial).not.toBe(wholeCode);
  expect(wholeCode.startsWith(partial)).toBe(true);
  await expect.poll(() => codeText(page), { timeout: 15_000 }).toBe(wholeCode);
  await expect(lines).toHaveCount(3);

  // The line joins on a measure boundary: its first sound is the first note of a measure.
  const staff = intro(page).getByRole('group', { name: 'Staff Band' });
  await expect(staff).toBeVisible({ timeout: 15_000 });
  await expect(intro(page).getByRole('img', { name: 'Piano roll of the Intro' })).toBeVisible();
  await expect.poll(() => outputPitch(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.firstSounding)).toMatch(/^(c4|g4)$/);
  await expect(intro(page).locator('.learning-code-sounding').first()).toHaveCSS('outline-color', 'rgb(244, 196, 48)');
  await expect(staff.locator('[data-sounding]').first()).toBeVisible();
  await expect(intro(page).locator('.learning-punch-hole[data-sounding]').first()).toBeVisible();
  expect(await seenFlag(page)).toBeNull();

  // The Intro ends after the melody and opens Backstage silent, as Skip does.
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible({ timeout: 25_000 });
  await expectBackstageSilent(page);
  expect(await seenFlag(page)).toBe('1');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible();
  await expect(intro(page)).toBeHidden();
});

test('lights tokens and notes only as the output clock reaches them', async ({ page }) => {
  test.setTimeout(60_000);
  await observeOutput(page);
  await controlOutputClock(page);
  await page.goto('/');
  await page.evaluate(() => { window.introOutputBeat = -1; });
  await page.getByRole('button', { name: english }).click();
  await expect.poll(() => page.evaluate(() => window.introOnsets.length), { timeout: 20_000 }).toBeGreaterThan(1);
  const [first, second] = await page.evaluate(() => window.introOnsets);
  expect(second - first).toBeCloseTo(60 / 112, 3);
  const sounding = intro(page).locator('.learning-code-sounding').filter({ hasText: /^[ce]4$/ });
  await expect(sounding).toHaveCount(0);
  await page.evaluate(() => { window.introOutputBeat = 0.05; });
  await expect(sounding).toHaveText('c4');
  await page.evaluate(() => { window.introOutputBeat = 1.05; });
  await expect(sounding).toHaveText('e4');
  const staff = intro(page).getByRole('group', { name: 'Staff Band' });
  await expect(staff.locator('[data-sounding]')).toHaveCount(1);
});

test('Skip before Go brings silence, opens Backstage with focus and remembers the visit', async ({ page }) => {
  await observeOutput(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible({ timeout: 25_000 });
  await expectBackstageSilent(page);
  expect(await seenFlag(page)).toBe('1');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible();
  await expect(intro(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Intro again' })).toBeVisible();
});

test('Skip in the middle of the piece stops the sound at once', async ({ page }) => {
  test.setTimeout(60_000);
  await observeOutput(page);
  await page.goto('/');
  await page.getByRole('button', { name: english }).click();
  await expect.poll(() => outputPitch(page), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expectBackstageSilent(page);
  expect(await seenFlag(page)).toBe('1');
});

test('still works without device storage', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });
  });
  await page.goto('/');
  await expect(intro(page)).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible();
  await expect(page.getByRole('button', { name: record })).toBeFocused();
  expect(errors).toEqual([]);
});

test.describe('on a return visit', () => {
  test.use({ storageState: seenIntroState() });

  test('Intro again starts the piece without a second tap', async ({ page }) => {
    test.setTimeout(60_000);
    await observeOutput(page);
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible();
    await page.getByRole('navigation', { name: 'More activities' }).getByRole('button', { name: 'Intro again' }).click();
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('button', { name: english })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
    await expect.poll(() => codeText(page), { timeout: 15_000 }).toBe(wholeCode);
    await expect.poll(() => outputPitch(page), { timeout: 20_000 }).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Skip' }).click();
    await expectBackstageSilent(page);
  });
});

test('leaves saved code and Mission progress alone and sends nothing', async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  const saved = [
    { name: 'scoreweave.learning-editor.code', value: 'setcpm(112/4)\n\n$: s("bd")' },
    { name: 'scoreweave.learning-editor.missions', value: '{"done":["pitch"]}' },
  ];
  await page.context().addInitScript(items => {
    for (const { name, value } of items) if (localStorage.getItem(name) === null) localStorage.setItem(name, value);
  }, saved);
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await observeOutput(page);
  await page.goto('/');
  await page.getByRole('button', { name: english }).click();
  await expect.poll(() => outputPitch(page), { timeout: 20_000 }).toBeGreaterThan(0);
  const before = requests.length;
  await page.getByRole('button', { name: 'Skip' }).click();
  await expectBackstageSilent(page);
  const stored = await page.evaluate(names => names.map(name => localStorage.getItem(name)), saved.map(({ name }) => name));
  expect(stored).toEqual(saved.map(({ value }) => value));
  const origin = new URL(baseURL!).origin;
  expect(requests.filter(url => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'))).toEqual([]);
  expect(requests.length).toBe(before);
});

for (const [locale, go, skip, label] of [
  ['en-US', 'Go', 'Skip', 'The melody'],
  ['de-DE', 'Los', 'Überspringen', 'Die Melodie'],
] as const) {
  test.describe(`in ${locale} with reduced motion`, () => {
    test.use({ locale, viewport: { width: 390, height: 844 }, hasTouch: true });

    test('shows the same code with localized controls and the line appears whole', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(page.getByRole('button', { name: skip })).toBeVisible();
      expect(await codeText(page)).toBe('setcpm(112/4)');
      await page.getByRole('button', { name: go, exact: true }).click();
      // No letter by letter: the whole line is there on the first look.
      await expect.poll(() => codeText(page)).not.toBe('setcpm(112/4)');
      expect(await codeText(page)).toBe(wholeCode);
      await expect(page.getByRole('status').filter({ hasText: label })).toBeVisible();
      await page.getByRole('button', { name: skip }).click();
      await expect(page.getByRole('button', { name: record })).toBeFocused();
      await expect(page.getByRole('navigation').getByRole('button', {
        name: locale === 'de-DE' ? 'Intro nochmal' : 'Intro again',
      })).toBeVisible();
    });
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`the Intro in the ${colorScheme} Loom on a phone`, () => {
    test.use({ colorScheme, locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true });

    test('fits 390 px, has big targets and readable text', async ({ page }) => {
      test.setTimeout(60_000);
      await observeOutput(page);
      await page.goto('/');
      const go = page.getByRole('button', { name: 'Los', exact: true });
      const skip = page.getByRole('button', { name: 'Überspringen' });
      await expectTouchTargets(page.locator('#intro button:visible'));
      await expect(go).toHaveCSS('background-color', 'rgb(200, 35, 110)');
      await expectReadableText(page.getByRole('heading', { level: 1, name: 'Code macht Musik' }));
      await expectReadableText(skip);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      await go.click();
      await expect(intro(page).getByRole('group', { name: 'Notenband' })).toBeVisible({ timeout: 20_000 });
      await expect(intro(page).getByRole('img', { name: 'Klavierrolle des Intros' })).toBeVisible();
      await expectReadableText(page.getByRole('status').filter({ hasText: 'Die Melodie' }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      const frame = page.locator('#intro .cm-scroller');
      expect(await frame.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(page.locator('#intro')).not.toHaveJSProperty('scrollLeft', 1);
      expect(await page.evaluate(() => document.activeElement?.closest('.cm-editor') === null)).toBe(true);
      await skip.click();
      await expect(page.getByRole('button', { name: 'Meine Stimme aufnehmen' })).toBeFocused();
    });
  });
}

test('ignores an unknown starting section and starts at the melody', async ({ page }) => {
  await page.addInitScript(() => { window.scoreweaveIntroStart = { section: 'nowhere' }; });
  await page.goto('/');
  expect(await codeText(page)).toBe('setcpm(112/4)');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('region', { name: 'Give the beat a voice.' })).toBeVisible();
});
