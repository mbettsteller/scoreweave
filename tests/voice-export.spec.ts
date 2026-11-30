import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

test('downloads the selected kept Voice Sound as a levelled C4 WAV with its trim', async ({ page }) => {
  await installVoiceMicrophone(page);
  await gotoInstrumentDemo(page);
  const exportVoice = page.getByRole('button', { name: 'Export', exact: true });
  await page.getByRole('button', { name: 'My voice', exact: true }).click();
  const start = page.getByRole('slider', { name: 'Start of sound' });
  await expect(start).toBeVisible();
  await start.press('End');
  await page.getByRole('button', { name: 'Use it' }).click();
  await expect(exportVoice).toBeHidden();
  await page.getByRole('button', { name: 'Keep my voice on this device' }).click();
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).click();
  const cat = page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });
  await expect(cat).toHaveAttribute('aria-pressed', 'true');

  await page.reload();

  await openInstrumentDemo(page);
  await expect(cat).toHaveAttribute('aria-pressed', 'false');
  await expect(exportVoice).toBeHidden();
  await cat.click();
  const [download] = await Promise.all([page.waitForEvent('download'), exportVoice.press('Enter', { timeout: 2000 })]);
  expect(download.suggestedFilename()).toBe('scoreweave-voice-cat.wav');
  const wav = await readFile(await download.path());

  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
  expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ');
  expect(wav.readUInt32LE(16)).toBe(16);
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt16LE(22)).toBe(1);
  const sampleRate = await page.evaluate(async () => {
    const context = new AudioContext();
    const rate = context.sampleRate;
    await context.close();
    return rate;
  });
  expect(wav.readUInt32LE(24)).toBe(sampleRate);
  expect(wav.readUInt32LE(28)).toBe(sampleRate * 2);
  expect(wav.readUInt16LE(32)).toBe(2);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(wav.toString('ascii', 36, 40)).toBe('data');
  const dataLength = wav.readUInt32LE(40);
  expect(dataLength).toBe(wav.length - 44);
  expect(dataLength / 2 / sampleRate).toBeCloseTo(0.1, 3);

  let peak = 0;
  const risingCrossings: number[] = [];
  let previous = 0;
  const startFrame = Math.round(0.02 * sampleRate);
  const endFrame = Math.round(0.07 * sampleRate);
  for (let frame = startFrame; frame < endFrame; frame++) {
    const sample = wav.readInt16LE(44 + 2 * frame);
    peak = Math.max(peak, Math.abs(sample));
    if (previous < 0 && sample >= 0) risingCrossings.push(frame);
    previous = sample;
  }
  expect(peak / 32768).toBeCloseTo(0.65, 2);
  const pitch = (risingCrossings.length - 1) * sampleRate / (risingCrossings.at(-1)! - risingCrossings[0]);
  expect(pitch).toBeCloseTo(261.63, 0);
});

test.describe('German Voice Sound export', () => {
  test.use({ locale: 'de-DE' });

  test('downloads an Echo tail with a German control and the English picture name', async ({ page }) => {
    await installVoiceMicrophone(page);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Meine Stimme', exact: true }).click();
    const start = page.getByRole('slider', { name: 'Anfang des Klangs' });
    await expect(start).toBeVisible();
    await start.press('End');
    await page.getByRole('button', { name: 'Echo', exact: true }).click();
    await page.getByRole('button', { name: 'Verwenden' }).click();
    await page.getByRole('button', { name: 'Meine Stimme auf diesem Gerät behalten' }).click();
    await page.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button', { name: 'Frosch' }).click();

    const exportVoice = page.getByRole('button', { name: 'Exportieren', exact: true });
    const [download] = await Promise.all([page.waitForEvent('download'), exportVoice.click()]);
    expect(download.suggestedFilename()).toBe('scoreweave-voice-frog.wav');
    const wav = await readFile(await download.path());
    const sampleRate = wav.readUInt32LE(24);
    const frameCount = wav.readUInt32LE(40) / 2;
    expect(frameCount / sampleRate).toBeCloseTo(0.7, 2);

    let echoPeak = 0;
    for (let frame = Math.round(0.62 * sampleRate); frame < Math.round(0.67 * sampleRate); frame++) {
      echoPeak = Math.max(echoPeak, Math.abs(wav.readInt16LE(44 + 2 * frame)));
    }
    expect(echoPeak / 32768).toBeGreaterThan(0.04);
  });
});
