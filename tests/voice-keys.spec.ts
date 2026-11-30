import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('plays the Voice Sound at G4 from a focused key and opens the singing mouth', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const keys = demo.getByRole('button', { name: /play my voice$/ });
  await expect(keys).toHaveCount(0);
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  await demo.getByRole('button', { name: 'Use it' }).click();
  const mouth = demo.locator('.demo-singing-mouth');
  const mouthHeight = () => mouth.evaluate(element => element.getBoundingClientRect().height);
  await expect(demo.getByRole('button', { name: 'C, play my voice' })).toHaveAttribute('data-struck', '');
  const open = await mouthHeight();
  await demo.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(keys).toHaveText(['C', 'D', 'E', 'F', 'G', 'A']);
  const closed = await mouthHeight();
  expect(open).toBeGreaterThan(closed);

  await demo.getByRole('button', { name: 'F, play my voice' }).focus();
  await page.keyboard.press('Tab');
  const g = demo.getByRole('button', { name: 'G, play my voice' });
  await expect(g).toBeFocused();
  await page.keyboard.press('Space');
  await expect(g).toHaveAttribute('data-struck', '');
  await expect.poll(mouthHeight, { intervals: [16] }).toBeGreaterThan(closed);
  await expect.poll(async () => Math.abs(await outputPitch(page) - 392), { intervals: [16] }).toBeLessThan(8);
  await expect(g).not.toHaveAttribute('data-struck');
  await expectSilentOutput(page, 150);

  await g.press('Enter');
  await expect(g).toHaveAttribute('data-struck', '');
  await demo.getByRole('button', { name: 'Read three notes' }).click();
  await expect(page.getByRole('heading', { name: 'Read three notes' })).toBeFocused();
  await expectSilentOutput(page, 150);
});

test.describe('German touch controls with reduced motion', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('lights Melody and tapped keys without moving the mouth while the Accompaniment continues', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    const keys = demo.getByRole('button', { name: /meine Stimme spielen$/ });
    const waitForNote = (note: number) => expect.poll(
      () => demo.locator(`#demo-staff [data-note="${note}"][data-active]`).count(), { intervals: [16] },
    ).toBe(1);
    const mouth = demo.locator('.demo-singing-mouth');
    const mouthHeight = () => mouth.evaluate(element => element.getBoundingClientRect().height);
    await demo.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();
    await demo.getByRole('button', { name: 'Verwenden' }).tap();
    await demo.getByRole('button', { name: 'Stopp', exact: true }).tap();
    await expect(keys).toHaveText(['C', 'D', 'E', 'F', 'G', 'A']);
    const closed = await mouthHeight();
    expect(closed).toBeGreaterThan(0);

    await demo.getByRole('button', { name: 'Abspielen', exact: true }).tap();
    const c = demo.getByRole('button', { name: 'C, meine Stimme spielen' });
    await expect(c).toHaveAttribute('data-struck', '');
    expect(await mouthHeight()).toBe(closed);

    await waitForNote(3);
    const a = demo.getByRole('button', { name: 'A, meine Stimme spielen' });
    // A4 belongs to the tapped key here. The bass enters at G3 on beat 1.5.
    await Promise.all([
      a.tap(),
      waitForNote(4),
      expect.poll(() => page.evaluate(() => (
        window.outputLevelNear!(440) > -30 && window.outputLevelNear!(196) > -47
      )), { intervals: [16], timeout: 650 }).toBe(true),
    ]);
    await expect(a).toHaveAttribute('data-struck', '');
    expect(await mouthHeight()).toBe(closed);
  });
});
