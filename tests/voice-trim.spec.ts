import { expect, test, type Locator } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeVoiceOutput, voiceDuration } from './voice-output';
import { expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

async function position(handle: Locator) {
  const bounds = (await handle.boundingBox())!;
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

test('dragging the end handle previews the shorter Voice Sound and dragging it back restores the audio', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await observeVoiceOutput(page);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'My voice', exact: true }).click();

  const start = page.getByRole('slider', { name: 'Start of sound' });
  const end = page.getByRole('slider', { name: 'End of sound' });
  await expect(start).toBeVisible();
  await expect(end).toBeVisible();
  const startTime = Number(await start.getAttribute('aria-valuenow'));
  const endTime = Number(await end.getAttribute('aria-valuenow'));
  expect(startTime).toBeGreaterThan(0.15);
  expect(endTime).toBeLessThan(1.75);
  expect(endTime - startTime).toBeCloseTo(1.1, 1);
  await expectSilentOutput(page, 32);

  const left = await position(start);
  const right = await position(end);
  await page.mouse.move(right.x, right.y);
  await page.mouse.down();
  await page.mouse.move((left.x + right.x) / 2, right.y, { steps: 5 });
  await expectSilentOutput(page, 32);
  const shortened = await voiceDuration(page, () => page.mouse.up());
  expect(shortened).toBeGreaterThan(420);
  expect(shortened).toBeLessThan(680);
  await expectSilentOutput(page, 32);

  const middle = await position(end);
  const restored = await voiceDuration(page, async () => {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(right.x, right.y, { steps: 5 });
    await page.mouse.up();
  });
  expect(restored).toBeGreaterThan(930);
  expect(restored).toBeLessThan(1220);
});

test('the keyboard moves the start handle and enforces the minimum Voice Sound trim', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await observeVoiceOutput(page);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'My voice', exact: true }).click();

  const start = page.getByRole('slider', { name: 'Start of sound' });
  const end = page.getByRole('slider', { name: 'End of sound' });
  const originalStart = Number(await start.getAttribute('aria-valuenow'));
  const originalEnd = Number(await end.getAttribute('aria-valuenow'));
  await expectSilentOutput(page, 32);

  await start.press('ArrowRight');
  expect(Number(await start.getAttribute('aria-valuenow'))).toBeCloseTo(originalStart + 0.01, 3);
  await voiceDuration(page, () => start.press('ArrowLeft'));
  expect(Number(await start.getAttribute('aria-valuenow'))).toBeCloseTo(originalStart, 3);
  await expectSilentOutput(page, 32);

  const duration = await voiceDuration(page, async () => {
    await start.press('End');
    await start.press('ArrowRight');
    await end.press('ArrowLeft');
  });
  expect(Number(await start.getAttribute('aria-valuenow'))).toBeCloseTo(originalEnd - 0.1, 3);
  expect(Number(await end.getAttribute('aria-valuenow'))).toBeCloseTo(originalEnd, 3);
  expect(duration).toBeGreaterThan(55);
  expect(duration).toBeLessThan(140);
});

test.describe('German touch controls', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('dragging a trim handle changes the preview, Melody and keys', async ({ page, context, browserName }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await observeVoiceOutput(page);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();

    const start = page.getByRole('slider', { name: 'Anfang des Klangs' });
    const end = page.getByRole('slider', { name: 'Ende des Klangs' });
    await expect(start).toBeVisible();
    await expect(end).toBeVisible();
    await expect(start).toHaveAttribute('aria-valuetext', /Sekunden/);
    await expectSilentOutput(page, 32);

    const from = await position(end);
    const to = { x: 8, y: from.y };
    let preview: number;
    if (browserName === 'chromium') {
      const touch = await context.newCDPSession(page);
      try {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        preview = await voiceDuration(page, async () => {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        });
      } finally {
        await touch.detach();
      }
    } else {
      // Playwright supports touch taps in these engines, and native mouse input for dragging.
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 5 });
      preview = await voiceDuration(page, () => page.mouse.up());
    }
    expect(preview).toBeGreaterThan(55);
    expect(preview).toBeLessThan(140);
    await expectSilentOutput(page, 32);

    const melody = await voiceDuration(page, () => page.getByRole('button', { name: 'Verwenden' }).press('Enter'));
    expect(melody).toBeGreaterThan(55);
    expect(melody).toBeLessThan(160);
    await page.getByRole('button', { name: 'Stopp', exact: true }).press('Enter');
    await expectSilentOutput(page, 32);

    const key = page.getByRole('button', { name: 'C, meine Stimme spielen' });
    const keyDuration = await voiceDuration(page, () => key.press('Space'));
    expect(keyDuration).toBeGreaterThan(55);
    expect(keyDuration).toBeLessThan(140);
  });
});
