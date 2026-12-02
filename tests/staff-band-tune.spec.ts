import { expect, test, type Locator } from '@playwright/test';
import { gotoInstrumentDemo } from './navigation';

async function expectBandFitsCodePanel(band: Locator, codePanel: Locator, count: number) {
  const measures = band.locator('.staff-band-measure');
  await expect(measures).toHaveCount(count);
  const panel = (await codePanel.boundingBox())!;
  for (const measure of await measures.all()) {
    const bounds = (await measure.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(panel.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(panel.x + panel.width + 1);
  }
}

test('engraves the Tune beneath its Strudel code and follows a rest edit', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  const codePanel = tune.getByRole('region', { name: 'Strudel code' });
  await expect(codePanel.locator('code')).toHaveText('$: note("<[c4 c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()');

  const band = codePanel.getByRole('group', { name: 'Staff Band', exact: true });
  const firstMeasure = band.getByRole('group', { name: /^Measure 1:/ });
  await expect(firstMeasure).toHaveAccessibleName('Measure 1: C4 quarter note, C4 quarter note, C4 quarter note, C4 quarter note');
  await expect(firstMeasure.locator('.staff-band-notehead')).toHaveCount(4);
  expect((await band.boundingBox())!.y).toBeGreaterThan((await codePanel.locator('code').boundingBox())!.y);
  await expectBandFitsCodePanel(band, codePanel, 4);

  await tune.getByRole('switch', { name: 'Measure 1, beat 1, C4' }).press('Space');
  await expect(codePanel.locator('code')).toContainText('<[~ c4 c4 c4]');
  await expect(firstMeasure).toHaveAccessibleName('Measure 1: quarter rest, C4 quarter note, C4 quarter note, C4 quarter note');
});

test.describe('German Tune on a phone', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('fits the band below the code and names notes and rests in German', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    await tune.getByRole('button', { name: 'Stopp', exact: true }).tap();
    const codePanel = tune.getByRole('region', { name: 'Strudel-Code' });
    await expect(codePanel.locator('code')).toHaveText(/\._staff\(\)$/);
    const band = codePanel.getByRole('group', { name: 'Notenband', exact: true });
    const firstMeasure = band.getByRole('group', { name: /^Takt 1:/ });
    await expect(firstMeasure).toHaveAccessibleName('Takt 1: C4 Viertelnote, C4 Viertelnote, C4 Viertelnote, C4 Viertelnote');
    await expectBandFitsCodePanel(band, codePanel, 2);

    await tune.getByRole('switch', { name: 'Takt 1, Schlag 1, C4' }).tap();
    await expect(firstMeasure).toHaveAccessibleName('Takt 1: Viertelpause, C4 Viertelnote, C4 Viertelnote, C4 Viertelnote');
    await tune.getByRole('switch', { name: 'Takt 1, Schlag 2, C4' }).tap();
    await expect(firstMeasure).toHaveAccessibleName('Takt 1: Halbe Pause, C4 Viertelnote, C4 Viertelnote');
  });
});
