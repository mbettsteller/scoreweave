import { expect, test } from '@playwright/test';
import { expectPianoPitch, expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('leaving the demo for pitch by keyboard cancels its sound until replay', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const play = demo.getByRole('button', { name: 'Play', exact: true });
  const openPitch = demo.getByRole('button', { name: 'Open pitch lesson' });
  const active = page.locator('#demo-staff [data-active]');

  await expect(play).toBeVisible();
  await expectSilentOutput(page);
  for (let i = 0; i < 3 && !await play.evaluate(button => button === document.activeElement); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(play).toBeFocused();
  await page.keyboard.press('Space');
  await expect(active.and(page.locator(':not([data-note="1"])'))).toBeVisible();
  await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);

  await openPitch.press('Enter');
  await expect(page.getByRole('heading', { name: 'C-major phrase' })).toBeFocused();
  await expect(demo).toBeHidden();
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page);

  const key = page.getByRole('button', { name: 'C4 on the piano' });
  await key.press('Space');
  await expect(key).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => outputPitch(page), { intervals: [16, 32] }).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await expect(demo.getByRole('heading')).toBeFocused();
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page);
  await play.press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);
});

test.describe('German touch navigation', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('leaving the demo for rhythm by touch cancels its sound until replay', async ({ page }) => {
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    const play = demo.getByRole('button', { name: 'Abspielen' });
    const openRhythm = demo.getByRole('button', { name: 'Rhythmuslektion öffnen' });
    const active = page.locator('#demo-staff [data-active]');
    const stop = demo.getByRole('button', { name: 'Stopp' });
    const piano = demo.getByRole('radio', { name: 'Klavier' });
    const marimba = demo.getByRole('radio', { name: 'Marimba' });
    await expect(stop).toBeVisible();
    await expect(piano).toBeChecked();
    await expect(demo.getByRole('button', { name: 'Tonhöhenlektion öffnen' })).toBeVisible();

    await play.tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await marimba.tap();
    await expect(marimba).toBeChecked();
    await expect(demo.getByRole('img', { name: 'Marimba' })).toHaveAttribute('data-sounding', /^[A-G]4$/);
    await stop.tap();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page);

    await play.tap();
    await expect(active.and(page.locator(':not([data-note="1"])'))).toBeVisible();
    await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);
    await openRhythm.tap({ timeout: 5000 });

    const lesson = page.getByRole('region', { name: 'Viertelnoten und Viertelpausen' });
    await expect(lesson).toBeVisible();
    await expect(demo).toBeHidden();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page);

    await lesson.getByRole('button', { name: 'Takt abspielen' }).tap();
    await expect(lesson.locator('[data-active]')).toHaveAttribute('data-beat', '1');
    await expectPianoPitch(page, 261.63);

    await lesson.getByRole('button', { name: 'Zurück zur Instrumenten-Demo' }).tap();
    await expect(lesson).toBeHidden();
    await expect(demo).toBeVisible();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page);
    await play.tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);
  });
});
