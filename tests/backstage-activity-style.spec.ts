import { expect, test, type Locator } from '@playwright/test';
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

async function expectKeyboardFocus(control: Locator) {
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS('outline-style', 'solid');
  await expect(control).toHaveCSS('outline-width', '3px');
  await expect(control).toHaveCSS('outline-color', 'rgb(244, 196, 48)');
  await expect(control).toHaveCSS('outline-offset', '2px');
  await expect(control).toHaveCSS('box-shadow', 'rgb(27, 33, 82) 0px 0px 0px 6px');
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`shows saffron keyboard focus on the footer in the ${colorScheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
    const credits = page.getByRole('link', { name: 'Licenses and credits' });
    await page.keyboard.press('Shift+Tab');
    await expectKeyboardFocus(credits);
  });
}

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
      const raise = tune.getByRole('button', { name: screen.raise });

      await expect(staff).toBeInViewport({ ratio: 1 });
      await expect(note).toBeInViewport({ ratio: 1 });
      await expect(lastBeat).toBeInViewport({ ratio: 1 });
      await expect(raise).toBeInViewport({ ratio: 1 });
      expect(await staff.evaluate(element => {
        const container = element.parentElement!;
        return container.scrollWidth - container.clientWidth;
      })).toBe(0);
      const stem = staff.locator('.vf-stem path').first();
      await expect(stem).toHaveCSS('stroke', 'rgb(27, 33, 82)');

      if (screen.hasTouch) {
        await note.tap();
        await raise.tap();
      } else {
        await staff.getByRole('switch', { name: /^Measure 1, beat 4,/ }).focus();
        await page.keyboard.press('Tab');
        await expectKeyboardFocus(note);
        await page.keyboard.press('Enter');
        await raise.press('Enter');
      }
      await expect(note).toHaveAttribute('aria-pressed', 'true');
      await expect(note).toHaveAccessibleName(screen.editedBeat);
      expect(await note.evaluate(element => getComputedStyle(element, '::before').borderStyle)).toBe('dashed');
      const sounding = staff.locator('[data-beat="5"][data-active]');
      await expect(sounding).toHaveCSS('animation-name', 'none');
      await expect.poll(() => sounding.evaluate(element => getComputedStyle(element, '::after').backgroundColor)).toBe('rgb(244, 196, 48)');

      const editedC = await drumOutputStepTone(page, 48, 261.63);
      const editedD = await drumOutputStepTone(page, 48, 293.66);
      expect(editedD).toBeGreaterThan(editedC * 1.2);
    });

    test('shows the selected voice effect in saffron and plays its echo', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await installVoiceMicrophone(page);
      await observeOutput(page);
      await observeVoiceOutput(page);
      await page.goto('/');
      await activate(page.getByRole('button', { name: screen.demo }));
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

      if (!screen.hasTouch) {
        await effects.getByRole('button', { name: 'None', exact: true }).focus();
        await page.keyboard.press('Tab');
        await expectKeyboardFocus(echo);
      }
      const heard = await voiceDuration(page, () => screen.hasTouch ? echo.tap() : page.keyboard.press('Enter'), {
        onsetLevel: 0.04, audibleLevel: 0.01, quietForMs: 250,
      });
      expect(heard).toBeGreaterThan(1200);
      await expect(echo).toHaveAttribute('aria-pressed', 'true');
      await expect(echo).toHaveCSS('background-color', 'rgb(244, 196, 48)');
    });

    test('shows a muted Drum Loop Line separately from the playhead and drops its sound', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await observeOutput(page, true);
      await page.goto('/');
      await activate(page.getByRole('button', { name: screen.drums }));
      const beat = page.getByRole('region', { name: screen.drums });
      const [openingKick] = await drumOutputSteps(page, 0, 1);
      expect(openingKick.rms).toBeGreaterThan(0.04);
      await activate(beat.getByRole('button', { name: screen.skip }));
      const kick = beat.getByRole('button', { name: screen.lineEnabled(1) });
      await expect(kick).toHaveCSS('background-color', 'rgb(244, 196, 48)');
      for (const line of [2, 3, 4]) {
        await activate(beat.getByRole('button', { name: screen.lineEnabled(line) }));
      }
      if (screen.hasTouch) {
        await kick.tap();
      } else {
        await beat.getByRole('button', { name: 'Line 1, slot 1, Kick, 4 per slot' }).focus();
        await page.keyboard.press('Tab');
        await expectKeyboardFocus(kick);
        await page.keyboard.press('Enter');
      }
      await expect(kick).toHaveAttribute('aria-pressed', 'false');
      await expect(kick).not.toHaveCSS('background-color', 'rgb(244, 196, 48)');
      const grid = beat.getByRole('img', { name: screen.steps });
      const playhead = grid.locator('[data-active]');
      await expect(playhead).toHaveCSS('background-color', 'rgb(244, 196, 48)');
      await expect(playhead).toHaveCSS('animation-name', 'none');

      const [muted] = await drumOutputSteps(page, 32, 1);
      expect(muted.rms).toBeLessThan(0.001);
    });
  });
}
