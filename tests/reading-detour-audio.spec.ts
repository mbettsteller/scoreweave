import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

const notes = [
  { letter: 'G', pitch: 'G4', fundamental: 392, mark: '13' },
  { letter: 'A', pitch: 'A4', fundamental: 440, mark: '14' },
  { letter: 'F', pitch: 'F4', fundamental: 349.23, mark: '16' },
];

for (const instrument of ['Piano', 'Marimba', 'My voice']) {
  test(`plays each correct reading answer once on ${instrument}`, async ({ page }) => {
    const usesVoice = instrument === 'My voice';
    if (usesVoice) await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrument demo' });
    if (usesVoice) {
      await demo.getByRole('button', { name: instrument, exact: true }).click();
      await demo.getByRole('button', { name: 'Use it' }).click();
    } else {
      await demo.getByRole('radio', { name: instrument }).check();
    }
    await demo.getByRole('button', { name: 'Read three notes' }).click();

    const detour = page.getByRole('region', { name: 'Read three notes' });
    const art = usesVoice
      ? detour.locator('.demo-singing-art')
      : detour.getByRole('img', { name: instrument });
    const mark = detour.locator('#demo-staff [data-asked]');
    const struck = art.locator('[data-struck]');
    await expect(art).toBeVisible();
    await expect(struck).toHaveCount(0);
    if (usesVoice) {
      await expectSilentOutput(page, 200, () => detour.getByRole('button', { name: 'C', exact: true }).click());
      await expect(mark).toHaveAttribute('data-note', '13');
      await expect(struck).toHaveCount(0);
    } else {
      await expectSilentOutput(page);
    }

    const monitor = await art.evaluateHandle(element => {
      const onsets: number[][] = [];
      const struckPitches = new Set<string>();
      const animatedPitches = new Set<string>();
      const mouth = element.querySelector('.demo-singing-mouth');
      const closedMouthHeight = mouth?.getBoundingClientRect().height ?? 0;
      const soundingQuestions = new Set<string | undefined>();
      let sounding: number[] | undefined;
      const timer = window.setInterval(() => {
        if (window.outputLevel!() < 0.002) {
          sounding = undefined;
          return;
        }
        if (!sounding) {
          sounding = [];
          onsets.push(sounding);
        }
        sounding.push(window.outputPitch!());
        const question = document.querySelector<HTMLElement>('#demo-staff [data-asked]');
        soundingQuestions.add(question?.dataset.note);
        const key = element.querySelector<HTMLElement>('[data-struck]');
        const pitch = key?.dataset.pitch ?? (key ? `${key.textContent}4` : undefined);
        if (!pitch) return;
        struckPitches.add(pitch);
        const mouthIsOpen = (mouth?.getBoundingClientRect().height ?? 0) > closedMouthHeight;
        if (mouthIsOpen || element.getAnimations({ subtree: true }).some(animation => animation.playState === 'running')) {
          animatedPitches.add(pitch);
        }
      }, 12);

      return {
        finish() {
          window.clearInterval(timer);
          return {
            onsets,
            struckPitches: [...struckPitches],
            animatedPitches: [...animatedPitches],
            soundingQuestions: [...soundingQuestions],
          };
        },
      };
    });

    for (const note of notes) {
      await expect(mark).toHaveAttribute('data-note', note.mark);
      await expect(struck).toHaveCount(0);
      const answer = detour.getByRole('button', { name: note.letter, exact: true });
      await answer.press('Space');
      if (note.letter === 'G') {
        if (usesVoice) await expect(answer).toHaveAttribute('aria-disabled', 'true');
        else await expect(struck).toHaveAttribute('data-pitch', note.pitch);
        await answer.press('Enter');
      }
    }
    await expect(detour.getByRole('button', { name: 'Back to the music' })).toBeVisible();
    await expect(struck).toHaveCount(0);
    expect(await art.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
    await expectSilentOutput(page);

    const result = await monitor.evaluate(value => value.finish());
    expect(result.onsets).toHaveLength(3);
    for (const [index, note] of notes.entries()) {
      // The piano stem emphasizes the second harmonic.
      // The marimba and the synthetic Voice Sound have a stronger fundamental.
      const expectedPeak = note.fundamental * (instrument === 'Piano' ? 2 : 1);
      const closest = Math.min(...result.onsets[index].map(frequency => Math.abs(frequency - expectedPeak)));
      expect(closest, `${note.pitch} should peak near ${expectedPeak} Hz`).toBeLessThan(8);
    }
    expect(result.struckPitches).toEqual(notes.map(note => note.pitch));
    expect(result.animatedPitches).toEqual(instrument === 'Piano' ? [] : notes.map(note => note.pitch));
    expect(result.soundingQuestions).toEqual(notes.map(note => note.mark));

    if (usesVoice) {
      await detour.getByRole('button', { name: 'Back to the music' }).click();
      await expect(demo.getByRole('button', { name: instrument, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(demo.getByRole('group', { name: instrument })).toBeVisible();
    }
  });
}

test('keeps the same note available after its audio fails to load', async ({ page }) => {
  await observeOutput(page);
  let failFirstRequest = true;
  await page.route(/\/demo-piano[^/]*\.wav$/, route => {
    if (!failFirstRequest) return route.continue();
    failFirstRequest = false;
    return route.abort();
  });
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Read three notes' }).click();

  const detour = page.getByRole('region', { name: 'Read three notes' });
  const mark = detour.locator('#demo-staff [data-asked]');
  const answer = detour.getByRole('button', { name: 'G', exact: true });
  const name = detour.getByRole('status').filter({ hasText: /^G$/ });
  const error = detour.getByRole('status').filter({ hasText: 'Audio playback failed. Try again.' });

  await answer.click();
  await expect(error).toBeVisible();
  await expectSilentOutput(page);
  await expect(mark).toHaveAttribute('data-note', '13');
  await expect(name).toHaveCount(0);
  await expect(answer).toBeEnabled();

  await answer.click();
  await expect(error).toHaveCount(0);
  await expect(name).toBeVisible();
  await expect(detour.getByRole('img', { name: 'Piano' }).locator('[data-struck]'))
    .toHaveAttribute('data-pitch', 'G4');
  await expect.poll(() => page.evaluate(() => window.outputLevel!()), {
    intervals: [16, 32], timeout: 500,
  }).toBeGreaterThan(0.002);
  await expect(mark).toHaveAttribute('data-note', '14');
});
