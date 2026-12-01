import { expect, test } from '@playwright/test';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';
import { installVoiceMicrophone } from './voice-microphone';
import { observeVoiceOutput, voiceDuration } from './voice-output';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

test.describe('Write a tune on a phone', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 844 } });

  test('shows both Measures without horizontal scrolling and plays the edited note', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    const staff = tune.getByRole('group', { name: "Zwei Takte im Viervierteltakt" });
    const note = staff.getByRole('button', { name: /^Takt 2, Schlag 1,/ });
    const lastBeat = staff.getByRole('switch', { name: /^Takt 2, Schlag 4,/ });

    await expect(staff).toBeInViewport();
    await expect(lastBeat).toBeInViewport();
    expect(await staff.evaluate(element => {
      const container = element.parentElement!;
      return container.scrollWidth - container.clientWidth;
    })).toBe(0);

    await note.tap();
    await tune.getByRole('button', { name: 'Note nach oben bewegen' }).tap();
    await expect(note).toHaveAttribute('aria-pressed', 'true');
    await expect(note).toHaveAccessibleName('Takt 2, Schlag 1, D4');
    const sounding = staff.locator('[data-beat="5"][data-active]');
    await expect(sounding).toHaveCSS('animation-name', 'none');
    expect(await sounding.evaluate(marker => getComputedStyle(marker).borderStyle))
      .not.toBe(await note.evaluate(button => getComputedStyle(button).borderStyle));

    const editedC = await drumOutputStepTone(page, 48, 261.63);
    const editedD = await drumOutputStepTone(page, 48, 293.66);
    expect(editedD).toBeGreaterThan(editedC * 1.2);
  });
});

test.describe('Voice Sound controls on desktop', () => {
  test.use({ locale: 'en-US', viewport: { width: 1440, height: 900 } });

  test('shows a keyboard-selected effect in ice blue and plays its echo', async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await observeVoiceOutput(page);
    await page.goto('/');
    const iceBlue = await page.locator('#backstage-primary').evaluate(button => getComputedStyle(button).backgroundColor);
    await openInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrument demo' });
    const voice = demo.getByRole('button', { name: 'My voice', exact: true });
    await voice.press('Enter');
    const effects = demo.getByRole('group', { name: 'Effect' });
    const echo = effects.getByRole('button', { name: 'Echo' });
    await expect(echo).toBeVisible();
    await expectSilentOutput(page, 150);

    const heard = await voiceDuration(page, () => echo.press('Space'), {
      onsetLevel: 0.04, audibleLevel: 0.01, quietForMs: 250,
    });
    expect(heard).toBeGreaterThan(1200);
    await expect(echo).toHaveAttribute('aria-pressed', 'true');
    await expect(echo).toHaveCSS('background-color', iceBlue);
    await expect(echo).toBeFocused();
    await expect(echo).toHaveCSS('outline-style', 'solid');
    await expect(echo).toHaveCSS('outline-color', 'rgb(188, 230, 255)');
  });
});

test.describe('Build a beat on a phone', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 844 } });

  test('shows a muted Drum Loop Line separately from the playhead and drops its sound', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await observeOutput(page, true);
    await page.goto('/');
    const iceBlue = await page.locator('#backstage-primary').evaluate(button => getComputedStyle(button).backgroundColor);
    await page.getByRole('button', { name: 'Baue einen Beat' }).tap();
    const beat = page.getByRole('region', { name: 'Baue einen Beat' });
    const [openingKick] = await drumOutputSteps(page, 0, 1);
    expect(openingKick.rms).toBeGreaterThan(0.04);
    await beat.getByRole('button', { name: 'Überspringen' }).tap();
    const kick = beat.getByRole('button', { name: 'Zeile 1 eingeschaltet' });
    await expect(kick).toHaveCSS('background-color', iceBlue);
    for (const line of [2, 3, 4]) {
      await beat.getByRole('button', { name: `Zeile ${line} eingeschaltet` }).tap();
    }
    await kick.tap();
    await expect(kick).toHaveAttribute('aria-pressed', 'false');
    await expect(kick).not.toHaveCSS('background-color', iceBlue);
    const grid = beat.getByRole('img', { name: '16 Schritte in einem Takt' });
    const playhead = grid.locator('[data-active]');
    await expect(playhead).toHaveCSS('background-color', iceBlue);
    await expect(playhead).toHaveCSS('animation-name', 'none');

    const [muted] = await drumOutputSteps(page, 32, 1);
    expect(muted.rms).toBeLessThan(0.001);
  });
});
