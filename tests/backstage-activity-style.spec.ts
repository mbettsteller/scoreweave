import { expect, test, type Locator } from '@playwright/test';
import { openInstrumentDemo } from './navigation';
import { installVoiceMicrophone } from './voice-microphone';
import { observeVoiceOutput, voiceDuration } from './voice-output';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

const screens = [
  {
    name: 'a German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true,
    tune: 'Schreibe eine Melodie', staff: 'Zwei Takte im Viervierteltakt',
    firstBeat: /^Takt 2, Schlag 1,/, lastBeat: /^Takt 2, Schlag 4,/,
    editedBeat: 'Takt 2, Schlag 1, D4', raise: 'Note nach oben bewegen',
    demo: 'Instrumenten-Demo', voice: 'Meine Stimme', effect: 'Effekt',
    drums: 'Baue einen Beat', skip: 'Überspringen', steps: '16 Schritte in einem Takt',
    lineEnabled: (line: number) => `Zeile ${line} eingeschaltet`,
  },
  {
    name: 'an English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false,
    tune: 'Write a tune', staff: 'Two measures in 4/4',
    firstBeat: /^Measure 2, beat 1,/, lastBeat: /^Measure 2, beat 4,/,
    editedBeat: 'Measure 2, beat 1, D4', raise: 'Move note up',
    demo: 'Instrument demo', voice: 'My voice', effect: 'Effect',
    drums: 'Build a beat', skip: 'Skip', steps: '16 steps in a measure',
    lineEnabled: (line: number) => `Line ${line} enabled`,
  },
];

for (const screen of screens) {
  test.describe(`Backstage activity controls on ${screen.name}`, () => {
    test.use({ locale: screen.locale, viewport: screen.viewport, hasTouch: screen.hasTouch });
    const activate = (button: Locator) => screen.hasTouch ? button.tap() : button.press('Enter');

    test('shows both Measures without horizontal scrolling and plays the edited note', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await observeOutput(page, true);
      await page.goto('/');
      await activate(page.getByRole('button', { name: screen.tune }));
      const tune = page.getByRole('region', { name: screen.tune });
      const staff = tune.getByRole('group', { name: screen.staff });
      const note = staff.getByRole('button', { name: screen.firstBeat });
      const lastBeat = staff.getByRole('switch', { name: screen.lastBeat });

      await expect(staff).toBeInViewport();
      await expect(lastBeat).toBeInViewport();
      expect(await staff.evaluate(element => {
        const container = element.parentElement!;
        return container.scrollWidth - container.clientWidth;
      })).toBe(0);
      const stem = staff.locator('.vf-stem path').first();
      await expect(stem).toHaveCSS('stroke', 'rgb(242, 245, 248)');

      await activate(note);
      await activate(tune.getByRole('button', { name: screen.raise }));
      await expect(note).toHaveAttribute('aria-pressed', 'true');
      await expect(note).toHaveAccessibleName(screen.editedBeat);
      await expect(note).toHaveCSS('border-style', 'solid');
      const sounding = staff.locator('[data-beat="5"][data-active]');
      await expect(sounding).toHaveCSS('animation-name', 'none');
      await expect(sounding).toHaveCSS('border-style', 'double');

      const editedC = await drumOutputStepTone(page, 48, 261.63);
      const editedD = await drumOutputStepTone(page, 48, 293.66);
      expect(editedD).toBeGreaterThan(editedC * 1.2);
    });

    test('shows the selected voice effect in ice blue and plays its echo', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await installVoiceMicrophone(page);
      await observeOutput(page);
      await observeVoiceOutput(page);
      await page.goto('/');
      const iceBlue = await page.locator('#backstage-primary').evaluate(button => getComputedStyle(button).backgroundColor);
      await openInstrumentDemo(page);
      const demo = page.getByRole('region', { name: screen.demo });
      if (!screen.hasTouch) {
        const scoreScroll = demo.locator('.demo-score-scroll');
        expect(await scoreScroll.evaluate(score => score.scrollWidth - score.clientWidth)).toBe(0);
      }
      const voice = demo.getByRole('button', { name: screen.voice, exact: true });
      await activate(voice);
      const effects = demo.getByRole('group', { name: screen.effect });
      const echo = effects.getByRole('button', { name: 'Echo' });
      await expect(echo).toBeVisible();
      await expectSilentOutput(page, 150);

      const heard = await voiceDuration(page, () => activate(echo), {
        onsetLevel: 0.04, audibleLevel: 0.01, quietForMs: 250,
      });
      expect(heard).toBeGreaterThan(1200);
      await expect(echo).toHaveAttribute('aria-pressed', 'true');
      await expect(echo).toHaveCSS('background-color', iceBlue);
      if (!screen.hasTouch) {
        await expect(echo).toBeFocused();
        await expect(echo).toHaveCSS('outline-style', 'solid');
        await expect(echo).toHaveCSS('outline-color', 'rgb(188, 230, 255)');
      }
    });

    test('shows a muted Drum Loop Line separately from the playhead and drops its sound', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await observeOutput(page, true);
      await page.goto('/');
      const iceBlue = await page.locator('#backstage-primary').evaluate(button => getComputedStyle(button).backgroundColor);
      await activate(page.getByRole('button', { name: screen.drums }));
      const beat = page.getByRole('region', { name: screen.drums });
      const [openingKick] = await drumOutputSteps(page, 0, 1);
      expect(openingKick.rms).toBeGreaterThan(0.04);
      await activate(beat.getByRole('button', { name: screen.skip }));
      const kick = beat.getByRole('button', { name: screen.lineEnabled(1) });
      await expect(kick).toHaveCSS('background-color', iceBlue);
      for (const line of [2, 3, 4]) {
        await activate(beat.getByRole('button', { name: screen.lineEnabled(line) }));
      }
      await activate(kick);
      await expect(kick).toHaveAttribute('aria-pressed', 'false');
      await expect(kick).not.toHaveCSS('background-color', iceBlue);
      const grid = beat.getByRole('img', { name: screen.steps });
      const playhead = grid.locator('[data-active]');
      await expect(playhead).toHaveCSS('background-color', iceBlue);
      await expect(playhead).toHaveCSS('animation-name', 'none');

      const [muted] = await drumOutputSteps(page, 32, 1);
      expect(muted.rms).toBeLessThan(0.001);
    });
  });
}
