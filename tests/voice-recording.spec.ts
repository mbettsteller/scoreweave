import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function waitForNote(page: Page, note: number) {
  await page.waitForFunction(
    note => document.querySelector(`#demo-staff [data-note="${note}"][data-active]`) !== null,
    note, { polling: 8, timeout: 2000 },
  );
}

async function waitForVoice(page: Page, frequency: number, timeout: number) {
  await page.waitForFunction(
    frequency => Math.abs(window.outputPitch!() - frequency) < 8 && window.outputLevel!() > 0.2,
    frequency, { polling: 8, timeout },
  );
}

test('records in silence, previews the levelled Voice Sound, and starts the Melody at measure one', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const voice = demo.getByRole('button', { name: 'My voice', exact: true });
  const active = demo.locator('#demo-staff [data-active]');

  await demo.getByRole('button', { name: 'Play', exact: true }).click();
  await waitForNote(page, 1);
  await voice.press('Space');
  await expect(demo.getByText('Your voice stays on this device.')).toBeVisible();
  await expect(demo.getByText('Recording… 2')).toBeVisible();
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page, 900);
  await expect(demo.getByText('Recording… 1')).toBeVisible();

  const useIt = demo.getByRole('button', { name: 'Use it' });
  await expect(useIt).toBeVisible();
  expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['ended']);
  await waitForVoice(page, 262, 380);
  await expectSilentOutput(page, 160);

  await useIt.press('Enter');
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await Promise.all([waitForNote(page, 1), waitForVoice(page, 262, 450)]);
  const marimba = demo.getByRole('radio', { name: 'Marimba' });
  const marimbaArt = demo.getByRole('img', { name: 'Marimba' });
  // The FFT needs recent audio to resolve the pitch. Switch when the marker lights.
  await Promise.all([
    waitForVoice(page, 392, 800),
    (async () => {
      await waitForNote(page, 3);
      await marimba.press('Space');
      await expect(marimba).toBeChecked();
      await expect(active).toHaveAttribute('data-note', '3');
      await expect(marimbaArt).toBeHidden();
    })(),
  ]);

  // The first voice G4 ends before the next note. The bass enters on beat 1.5.
  await expect.poll(async () => Math.abs(await outputPitch(page) - 196) < 8, {
    intervals: [16], timeout: 620,
  }).toBe(true);
  await waitForNote(page, 4);
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'G4');

  await waitForNote(page, 6);
  await voice.press('Space');
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'E4');
  await Promise.all([
    waitForVoice(page, 294, 950),
    (async () => {
      await waitForNote(page, 7);
      await demo.getByRole('radio', { name: 'Piano' }).press('Space');
      await expect(active).toHaveAttribute('data-note', '7');
    })(),
  ]);
  await expect.poll(async () => {
    const position = page.locator('#demo-staff [data-note="8"][data-active]');
    const pianoF = demo.getByRole('img', { name: 'Piano' }).and(page.locator('[data-sounding="F4"]'));
    return await position.count() === 1 && await pianoF.count() === 1;
  }, { intervals: [16], timeout: 1100 }).toBe(true);
});

test.describe('German touch controls', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('records again and keeps the chosen voice through activities until reload', async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    const voice = demo.getByRole('button', { name: 'Meine Stimme', exact: true });
    const useIt = demo.getByRole('button', { name: 'Verwenden' });
    const active = demo.locator('#demo-staff [data-active]');

    await voice.tap();
    await expect(demo.getByText('Deine Stimme bleibt auf diesem Gerät.')).toBeVisible();
    await expect(demo.getByText('Aufnahme… 2')).toBeVisible();
    await demo.getByRole('button', { name: 'Nochmal' }).tap();
    await expect(useIt).toBeHidden();
    await expect(active).toHaveCount(0);
    await expect(demo.getByText('Aufnahme… 2')).toBeVisible();
    await expectSilentOutput(page, 250);
    await expect(useIt).toBeVisible();
    expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState)))
      .toEqual(['ended', 'ended']);

    await useIt.tap();
    await demo.getByRole('button', { name: 'Tonhöhenlektion öffnen' }).tap();
    await page.getByRole('button', { name: 'Zurück zur Instrumenten-Demo' }).tap();
    await expect(voice).toHaveAttribute('aria-pressed', 'true');
    await expect(active).toHaveCount(0);
    await demo.getByRole('button', { name: 'Rhythmuslektion öffnen' }).tap();
    await page.getByRole('button', { name: 'Zurück zur Instrumenten-Demo' }).tap();
    await expect(voice).toHaveAttribute('aria-pressed', 'true');

    await demo.getByRole('button', { name: 'Drei Noten lesen' }).tap();
    const detour = page.getByRole('region', { name: 'Drei Noten lesen' });
    await detour.getByRole('button', { name: 'Zurück', exact: true }).tap();
    await expect(voice).toHaveAttribute('aria-pressed', 'true');
    await waitForNote(page, 1);
    await Promise.all([waitForNote(page, 3), waitForVoice(page, 392, 850)]);

    await page.reload();

    await openInstrumentDemo(page);
    await expect(demo.getByRole('radio', { name: 'Klavier' })).toBeChecked();
    await expect(voice).toHaveAttribute('aria-pressed', 'false');
    await voice.tap();
    await expect(demo.getByText('Aufnahme… 2')).toBeVisible();
  });
});
