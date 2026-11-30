import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

function tuneView(page: Page) {
  return page.getByRole('region', { name: 'Write a tune' });
}

async function openTune(page: Page) {
  await page.getByRole('button', { name: 'Write a tune' }).click();
  await tuneView(page).getByRole('button', { name: 'Stop' }).click();
}

async function setG4(page: Page, beat: number, measure = 1) {
  const tune = tuneView(page);
  await tune.getByRole('button', { name: `Measure ${measure}, beat ${beat}, C4` }).press('Space');
  const up = tune.getByRole('button', { name: 'Move note up' });
  for (let i = 0; i < 4; i++) await up.press('Space');
  await expect(tune.getByRole('button', { name: `Measure ${measure}, beat ${beat}, G4` })).toHaveAttribute('aria-pressed', 'true');
}

async function expectG4(page: Page) {
  await expect.poll(async () => Math.abs(await outputPitch(page, -38) - 392), {
    intervals: [10, 16],
    timeout: 260,
  }).toBeLessThan(8);
}

test('starts on piano and switches to marimba on the next Tune note', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await openTune(page);
  const tune = tuneView(page);
  await expect(tune.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await expect(tune.getByRole('radio', { name: 'My voice' })).toHaveCount(0);
  await setG4(page, 2);

  const active = tune.locator('.tune-sounding[data-active]');
  await tune.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  const marimba = tune.getByRole('radio', { name: 'Marimba' });
  await marimba.press('Space');
  await expect(marimba).toBeChecked();
  await expect(active).toHaveAttribute('data-beat', '1');
  await expect(active).toHaveAttribute('data-beat', '2', { timeout: 700 });
  await expectG4(page);
});

test('plays G4 with a recorded Voice Sound and leaves the next Quarter Rest silent', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  await demo.getByRole('button', { name: 'Big hall' }).press('Space');
  await demo.getByRole('button', { name: 'Use it' }).click();
  await openTune(page);
  const tune = tuneView(page);
  const voice = tune.getByRole('radio', { name: 'My voice' });
  await expect(voice).toBeVisible();
  await voice.press('Space');
  await setG4(page, 1);
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');

  await tune.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(tune.locator('.tune-sounding[data-active]')).toHaveAttribute('data-beat', '1');
  await expectG4(page);
  await expect(tune.locator('.tune-sounding[data-active]')).toHaveCount(0, { timeout: 800 });
  const output = async () => page.evaluate(() => window.outputLevel!());
  await expect.poll(output, { intervals: [10, 16], timeout: 250 }).toBeLessThan(0.0001);

  await tune.getByRole('button', { name: 'Back' }).press('Space');
  await demo.getByRole('button', { name: 'Keep my voice on this device' }).press('Space');
  await demo.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await expect(demo.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' })).toBeVisible();
  await page.reload();
  await openInstrumentDemo(page);
  await openTune(page);
  await expect(voice).toBeVisible();
  await expect(tune.getByRole('radio', { name: 'Piano' })).toBeChecked();
});


test('keeps the Melody on the beat when a score edit moves the next onset', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await openTune(page);
  const tune = tuneView(page);
  await setG4(page, 2, 2);
  const active = tune.locator('.tune-sounding[data-active]');
  await tune.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(active).toHaveAttribute('data-beat', '4');
  await tune.getByRole('radio', { name: 'Marimba' }).press('Space');
  await tune.getByRole('switch', { name: 'Measure 2, beat 1, C4' }).press('Space');
  await expect(active).toHaveCount(0, { timeout: 800 });
  await expect.poll(() => page.evaluate(() => window.outputLevel!()), {
    intervals: [10, 16], timeout: 250,
  }).toBeLessThan(0.0001);
  await expect(active).toHaveAttribute('data-beat', '6', { timeout: 750 });
  await expectG4(page);
});

test('plays Before and After on the selected instrument', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await openTune(page);
  const tune = tuneView(page);
  await setG4(page, 1);
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await tune.getByRole('radio', { name: 'Marimba' }).press('Space');
  for (const version of ['Before', 'After']) {
    await tune.getByRole('button', { name: version, exact: true }).press('Space');
    await expectG4(page);
    await tune.getByRole('button', { name: 'Stop', exact: true }).press('Space');
  }
});
