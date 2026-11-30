import { expect, test } from '@playwright/test';
import { drumOutputSteps, expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('opening Build a beat replaces the demo with a fresh kick loop', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const open = demo.getByRole('button', { name: 'Build a beat' });
  await demo.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(demo.locator('[data-active]')).toBeVisible();
  await open.press('Enter', { timeout: 2000 });

  const lesson = page.getByRole('region', { name: 'Build a beat' });
  const stop = lesson.getByRole('button', { name: 'Stop' });
  const play = lesson.getByRole('button', { name: 'Play' });
  const back = lesson.getByRole('button', { name: 'Back to instrument demo' });
  await expect(lesson.getByRole('heading')).toBeFocused();
  await expect(demo).toBeHidden();
  await expect(demo.locator('[data-active]')).toHaveCount(0);
  await expect(lesson.locator('code')).toHaveText('$: s("bd*4")');
  await expect(lesson.locator('code [data-active]')).toHaveText('bd*4');
  await expect(lesson.locator('.drum-steps [data-active]')).toHaveCount(1);
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 1000 }).toBeGreaterThan(0);

  await stop.press('Enter');
  await expect(lesson.locator('[data-active]')).toHaveCount(0);
  await expectSilentOutput(page, 700);
  await play.press('Space');
  await expect(lesson.locator('code [data-active]')).toHaveText('bd*4');
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 1000 }).toBeGreaterThan(0);
  await back.press('Enter');
  await expect(demo.getByRole('heading')).toBeFocused();
  await expect(lesson).toBeHidden();
  await expectSilentOutput(page, 850);

  await open.press('Enter');
  await lesson.getByRole('button', { name: 'Skip' }).press('Enter');
  await expect(lesson.locator('code')).toHaveText(['$: s("bd*4")', '$: s("~ sd")', '$: s("hh*8")', '$: s("~ ~ ~ cp")']);
  await expect(lesson.locator('code [data-active]').filter({ hasText: /^hh\*8$/ })).toBeVisible();
  await back.press('Enter');
  await open.press('Enter');
  await expect(lesson.locator('code')).toHaveText('$: s("bd*4")');
});

test('a cold clap sample does not delay the first guided kick', async ({ page }) => {
  await observeOutput(page);
  let releaseClap!: () => void;
  const clapReady = new Promise<void>(resolve => { releaseClap = resolve; });
  await page.route(/\/cp(?:-[^/]+)?\.wav$/, async route => {
    await clapReady;
    await route.continue();
  });

  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  try {
    const drums = page.getByRole('region', { name: 'Build a beat' });
    await expect(drums.locator('code [data-active]')).toHaveText('bd*4', { timeout: 1200 });
    await expect.poll(() => outputPitch(page), { timeout: 1000 }).toBeGreaterThan(0);
  } finally {
    releaseClap();
  }
});

test.describe('German touch guide with reduced motion', () => {
  test.use({
    locale: 'de-DE',
    hasTouch: true,
    viewport: { width: 390, height: 720 },
  });

  test('each line starts at the next measure and lights up where it sounds', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await demo.getByRole('button', { name: 'Baue einen Beat' }).tap();

    const lesson = page.getByRole('region', { name: 'Baue einen Beat' });
    const next = lesson.getByRole('button', { name: 'Weiter' });
    const explanation = lesson.locator('#drum-explanation');
    const code = lesson.locator('code');
    const steps = lesson.getByRole('img', { name: '16 Schritte in einem Takt' });
    const lit = steps.locator('[data-active]');
    await expect(steps.locator('[data-step]')).toHaveCount(16);
    await expect(explanation).toContainText('Bassdrum');

    const [firstKick] = await drumOutputSteps(page, 0, 1);
    expect(firstKick.rms).toBeGreaterThan(0.04);
    await next.tap();
    await expect(explanation).toContainText('Snaredrum');
    await expect(code.nth(1)).toHaveText('$: s("~ sd")');

    await drumOutputSteps(page, 16, 1);
    await next.tap();
    await expect(explanation).toContainText('Hi-Hat');
    await expect(code.nth(2)).toHaveText('$: s("hh*8")');
    await expect.poll(async () => {
      const step = await lit.getAttribute('data-step');
      return step === '9' && await code.nth(1).locator('[data-active]').allTextContents();
    }, { intervals: [16, 24] }).toEqual(['sd']);

    await drumOutputSteps(page, 32, 1);
    await next.tap();
    await expect(explanation).toContainText('klatscht');
    await expect(code.nth(3)).toHaveText('$: s("~ ~ ~ cp")');
    await expect.poll(async () => {
      const step = await lit.getAttribute('data-step');
      return step === '3' && await code.nth(2).locator('[data-active]').allTextContents();
    }, { intervals: [16, 24] }).toEqual(['hh*8']);
    await lesson.getByRole('button', { name: 'Fertig' }).tap();
    await expect(explanation).toBeHidden();

    const output = await drumOutputSteps(page, 0, 64);
    const audibleOnsets = (measure: number) => output.slice(measure * 16, (measure + 1) * 16)
      .flatMap(({ rms, attack }, step) => rms > 0.035 || attack > 0.003 ? [step] : []);
    expect(audibleOnsets(0)).toEqual([0, 4, 8, 12]);
    expect(audibleOnsets(1)).toEqual([0, 4, 8, 12]);
    expect(output[24].attack).toBeGreaterThan(3 * output[8].attack);
    expect(audibleOnsets(2)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(audibleOnsets(3)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(output[60].attack).toBeGreaterThan(1.4 * output[44].attack);
    await lesson.getByRole('button', { name: 'Zurück zur Instrumenten-Demo' }).tap();
    await expect(demo).toBeVisible();
    await expectSilentOutput(page, 600);
  });
});
