import { expect, test, type Locator, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeVoiceOutput, voiceDuration } from './voice-output';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

async function listenToVoice(page: Page, button: Locator, milliseconds: number) {
  const listen = page.evaluate(async milliseconds => {
    const deadline = performance.now() + 2000;
    while (window.outputLevel!() < 0.04 && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 8));
    }
    const start = performance.now();
    let lastSound = -1;
    let sideband = -Infinity;
    let pitch = 0;
    while (performance.now() - start < milliseconds) {
      const elapsed = performance.now() - start;
      if (window.outputLevel!() > 0.01) lastSound = elapsed;
      if (elapsed > 150 && elapsed < 550) {
        sideband = Math.max(sideband, window.outputLevelNear!(316.63));
        pitch = window.outputPitch!();
      }
      await new Promise(resolve => setTimeout(resolve, 8));
    }
    return { lastSound, sideband, pitch };
  }, milliseconds);
  const [sound] = await Promise.all([listen, button.click()]);
  return sound;
}

test('previews a single selected effect and echoes after the original Voice Sound ends', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  const effects = demo.getByRole('group', { name: 'Effect' });
  await expect(effects.getByRole('button')).toHaveText(['None', 'Echo', 'Big hall', 'Robot']);
  const none = effects.getByRole('button', { name: 'None' });
  await expect(none).toHaveAttribute('aria-pressed', 'true');
  await expectSilentOutput(page, 150);
  const dry = await listenToVoice(page, none, 1350);
  const echo = await listenToVoice(page, effects.getByRole('button', { name: 'Echo' }), 1850);
  await expect(effects.getByRole('button', { pressed: true })).toHaveText('Echo');
  expect(dry.lastSound).toBeGreaterThan(900);
  expect(echo.lastSound).toBeGreaterThan(dry.lastSound + 300);
  expect(echo.lastSound).toBeLessThan(1800);
});

test('hears Big hall in the preview and on a Voice Sound key', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await observeVoiceOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  const effects = demo.getByRole('group', { name: 'Effect' });
  const hall = effects.getByRole('button', { name: 'Big hall' });
  await expect(hall).toBeVisible();
  await expectSilentOutput(page, 150);
  const duration = (button: Locator) => voiceDuration(page, () => button.click(), {
    onsetLevel: 0.04, audibleLevel: 0.01, quietForMs: 250,
  });
  const dry = await duration(effects.getByRole('button', { name: 'None' }));
  const preview = await duration(hall);
  expect(dry).toBeGreaterThan(900);
  expect(preview).toBeGreaterThan(dry + 650);
  await demo.getByRole('button', { name: 'Use it' }).click();
  await expect.poll(() => outputPitch(page), { intervals: [16, 32] }).toBeGreaterThan(0);
  await demo.getByRole('button', { name: 'Stop', exact: true }).click();
  await expectSilentOutput(page, 150);
  const key = await duration(demo.getByRole('button', { name: 'C, play my voice' }));
  expect(key).toBeGreaterThan(dry + 650);
  expect(Math.abs(preview - key)).toBeLessThan(80);
});

test('switching to an Echo Voice Sound starts with the next Melody note and its own echo', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 587.33 });
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const voice = demo.getByRole('button', { name: 'My voice', exact: true });
  await voice.press('Space');
  await demo.getByRole('button', { name: 'Echo', exact: true }).press('Space');
  await demo.getByRole('button', { name: 'Use it' }).press('Space');
  await demo.getByRole('button', { name: 'Stop', exact: true }).press('Space');
  await demo.getByRole('radio', { name: 'Piano' }).check();
  await expectSilentOutput(page, 150);

  const listen = page.evaluate(async () => {
    let previousNote = -Infinity;
    let firstVoiceNote = -Infinity;
    const deadline = performance.now() + 3000;
    while (performance.now() < deadline) {
      const note = document.querySelector<HTMLElement>('#demo-staff [data-active]')?.dataset.note;
      if (note === '2' || note === '3') {
        previousNote = Math.max(previousNote, window.outputLevelNear!(587.33));
        firstVoiceNote = Math.max(firstVoiceNote, window.outputLevelNear!(740));
      }
      if (note === '4') break;
      await new Promise(resolve => setTimeout(resolve, 8));
    }
    return { previousNote, firstVoiceNote };
  });

  await demo.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await demo.locator('#demo-staff [data-note="1"][data-active]').waitFor({ state: 'attached' });
  await voice.press('Space');
  const heard = await listen;
  expect(heard.firstVoiceNote).toBeGreaterThan(-35);
  // The piano played C4. No earlier Voice Sound note should echo over E4 or G4.
  expect(heard.previousNote).toBeLessThan(-45);
});

test.describe('German Voice Sound effects', () => {
  test.use({ locale: 'de-DE' });

  test('Robot adds an audible modulation without changing the note', async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await demo.getByRole('button', { name: 'Meine Stimme', exact: true }).click();
    const effects = demo.getByRole('group', { name: 'Effekt' });
    await expect(effects.getByRole('button')).toHaveText(['Kein Effekt', 'Echo', 'Große Halle', 'Roboter']);
    await expectSilentOutput(page, 150);
    const dry = await listenToVoice(page, effects.getByRole('button', { name: 'Kein Effekt' }), 1350);
    const robot = await listenToVoice(page, effects.getByRole('button', { name: 'Roboter' }), 1350);
    expect(robot.sideband).toBeGreaterThan(dry.sideband + 20);
    expect(Math.abs(robot.pitch - 261.63)).toBeLessThan(8);
  });
});

for (const effect of ['Echo', 'Big hall']) {
  test(`${effect} rings past the last Melody note and falls quiet before the repeat`, async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrument demo' });
    await demo.getByRole('button', { name: 'My voice', exact: true }).click();
    await demo.getByRole('button', { name: effect, exact: true }).click();
    await expectSilentOutput(page, 150);

    const listen = page.evaluate(async () => {
      const level = window.outputLevel!;
      const nextSample = () => new Promise(resolve => setTimeout(resolve, 8));
      const deadline = performance.now() + 4000;
      while (level() < 0.04 && performance.now() < deadline) await nextSample();
      const start = performance.now();
      let tail = 0;
      let gap = Infinity;
      let repeated = 0;
      while (performance.now() - start < 8750) {
        const elapsed = performance.now() - start;
        const current = level();
        // The written gate ends at 8.304 s. The loop repeats at 8.571 s.
        if (elapsed >= 8340 && elapsed < 8410) tail = Math.max(tail, current);
        if (elapsed >= 8500 && elapsed < 8580) gap = Math.min(gap, current);
        if (elapsed >= 8600) repeated = Math.max(repeated, current);
        await nextSample();
      }
      return { tail, gap, repeated };
    });
    const [mix] = await Promise.all([listen, demo.getByRole('button', { name: 'Use it' }).click()]);
    expect(mix.tail).toBeGreaterThan(0.025);
    expect(mix.gap).toBeLessThan(0.002);
    expect(mix.repeated).toBeGreaterThan(0.1);
  });
}

test('the Reading Detour lets Echo ring after the sung answer', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  await demo.getByRole('button', { name: 'Echo', exact: true }).click();
  await demo.getByRole('button', { name: 'Use it' }).click();
  await demo.getByRole('button', { name: 'Read three notes' }).click();
  await expectSilentOutput(page, 150);

  const detour = page.getByRole('region', { name: 'Read three notes' });
  const echo = await listenToVoice(page, detour.getByRole('button', { name: 'G', exact: true }), 1500);
  expect(Math.abs(echo.pitch - 392)).toBeLessThan(8);
  expect(echo.lastSound).toBeGreaterThan(750);
  expect(echo.lastSound).toBeLessThan(1050);
});
