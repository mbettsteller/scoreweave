import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { drumOutputSteps, expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

async function downloadFile(page: Page, button: Locator, filename: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.press('Enter', { timeout: 2000 })]);
  expect(download.suggestedFilename()).toBe(filename);
  return readFile(await download.path());
}

test('exports the current guided code without a picture name', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const file = await downloadFile(page, drums.getByRole('button', { name: 'Export code' }), 'staffweave-drum-loop.txt');
  expect(file.toString()).toBe('// Made with Staffweave\n$: s("bd*4")\n');
});

const beatSeconds = 60 / 112;

function readPcm(wav: Buffer) {
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
  expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ');
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.readUInt16LE(34)).toBe(16);
  const rate = wav.readUInt32LE(24);
  expect([44_100, 48_000]).toContain(rate);
  expect(wav.toString('ascii', 36, 40)).toBe('data');
  expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  expect((wav.length - 44) / 2).toBe(Math.round(16 * beatSeconds * rate));
  return {
    rate,
    sample: (index: number) => wav.readInt16LE(44 + index * 2) / 32768,
  };
}

test('exports four measures of drums while the loop keeps playing', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const exportSound = drums.getByRole('button', { name: 'Export sound' });
  const [firstKick] = await drumOutputSteps(page, 0, 1);
  expect(firstKick.rms).toBeGreaterThan(0.05);
  const wav = await downloadFile(page, exportSound, 'staffweave-drum-loop.wav');
  const { rate, sample } = readPcm(wav);
  for (let measure = 0; measure < 4; measure++) {
    const start = Math.round(measure * 4 * beatSeconds * rate);
    const attack = Array.from({ length: 1000 }, (_, frame) => Math.abs(sample(start + frame)));
    expect(Math.max(...attack)).toBeGreaterThan(0.05);
  }
  const [nextMeasure] = await drumOutputSteps(page, 16, 1);
  expect(nextMeasure.rms).toBeCloseTo(firstKick.rms, 2);

  await drums.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expectSilentOutput(page, 200);
  const stoppedWav = await downloadFile(page, exportSound, 'staffweave-drum-loop.wav');
  expect(stoppedWav.equals(wav)).toBe(true);
  await expectSilentOutput(page, 700);
});

test('highlights and exports the audible drum token while an edit is queued', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const code = drums.locator('code').first();
  const exportSound = drums.getByRole('button', { name: 'Export sound' });
  const exportCode = drums.getByRole('button', { name: 'Export code' });
  await drumOutputSteps(page, 0, 1);
  const initial = await downloadFile(page, exportSound, 'staffweave-drum-loop.wav');

  await drums.getByRole('button', { name: 'Skip' }).press('Enter');
  await drums.getByRole('button', { name: 'Line 1, slot 1, Kick, change sound' }).press('Enter');
  await expect(drums.getByRole('button', { name: 'Line 1, slot 1, Snare, change sound' })).toBeFocused();

  const step = drums.locator('.drum-steps [data-active]');
  await expect.poll(async () => {
    return await step.getAttribute('data-step') === '5'
      && await code.locator('[data-active]').allTextContents();
  }, { intervals: [16, 24], timeout: 1300 }).toEqual(['bd*4']);
  const visible = await drums.locator('code').allTextContents();
  const text = await downloadFile(page, exportCode, 'staffweave-drum-loop.txt');
  expect(text.toString()).toBe(['// Made with Staffweave', ...visible, ''].join('\n'));
  const queued = await downloadFile(page, exportSound, 'staffweave-drum-loop.wav');
  expect(queued.equals(initial)).toBe(true);
  await expect(code).toHaveText('$: s("sd*4")');

  const snareCount = drums.getByRole('button', { name: 'Line 1, slot 1, Snare, 4 per slot' });
  await snareCount.press('Enter');
  await expect.poll(async () => {
    return await step.getAttribute('data-step') === '5'
      && await code.locator('[data-active]').allTextContents();
  }, { intervals: [16, 24], timeout: 1300 }).toEqual(['sd*4']);
  await expect(code).toHaveText('$: s("sd*8")');
  await drums.getByRole('button', { name: 'Line 1 enabled' }).press('Space');
  await expect.poll(async () => {
    return await step.getAttribute('data-step') === '5'
      && await code.locator('[data-active]').allTextContents();
  }, { intervals: [16, 24], timeout: 1300 }).toEqual(['sd*8']);
  await expect(code).toHaveText('_$: s("sd*8")');
  await expect(code.locator('[data-active]')).toHaveCount(0);
});

test('WAV export follows audible Melody changes and uses editor choices when stopped', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const melody = drums.getByRole('checkbox', { name: 'Melody' });
  const marimba = drums.getByRole('radio', { name: 'Marimba' });
  const exportSound = drums.getByRole('button', { name: 'Export sound' });
  const filename = 'staffweave-drum-loop.wav';
  const wav = () => downloadFile(page, exportSound, filename);

  await drumOutputSteps(page, 0, 1);
  const kick = await wav();
  await expect(melody).toBeEnabled();
  await melody.press('Space');
  expect((await wav()).equals(kick)).toBe(true);

  await drumOutputSteps(page, 16, 1);
  await expect(drums.locator('.drum-steps [data-step="2"]')).toHaveAttribute('data-active', '');
  const piano = await wav();
  expect(piano.equals(kick)).toBe(false);
  const switching = page.waitForEvent('download');
  await drums.evaluate(region => {
    region.querySelector<HTMLInputElement>('input[value="marimba"]')!.click();
    region.querySelector<HTMLButtonElement>('#drum-export-sound')!.click();
  });
  expect((await readFile(await (await switching).path())).equals(piano)).toBe(true);

  await drumOutputSteps(page, 20, 1);
  const mallets = await wav();
  expect(mallets.equals(piano)).toBe(false);
  await melody.press('Space');
  expect((await wav()).equals(mallets)).toBe(true);

  await drums.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  expect((await wav()).equals(kick)).toBe(true);
});

test.describe('German exports', () => {
  test.use({ locale: 'de-DE' });

  test('keeps the English picture name and includes every visible muted line', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Baue einen Beat' }).press('Enter');
    const drums = page.getByRole('region', { name: 'Baue einen Beat' });
    await drums.getByRole('button', { name: 'Überspringen' }).press('Enter');
    const snareToggle = drums.getByRole('button', { name: 'Zeile 2 eingeschaltet' });
    await snareToggle.press('Space');
    await drums.getByRole('button', { name: 'Behalten', exact: true }).press('Enter');
    await drums.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button', { name: 'Katze' }).press('Enter');
    const cat = drums.getByRole('group', { name: 'Gespeicherte Beats' }).getByRole('button', { name: 'Katze' });
    await expect(cat).toHaveAttribute('aria-pressed', 'true');

    const visibleCode = await drums.locator('code').allTextContents();
    expect(visibleCode).toEqual(['$: s("bd*4")', '_$: s("~ sd")', '$: s("hh*8")', '$: s("~ ~ ~ cp")']);
    const exportCode = drums.getByRole('button', { name: 'Code exportieren' });
    const file = await downloadFile(page, exportCode, 'staffweave-drum-loop-cat.txt');
    expect(file.toString()).toBe(['// Made with Staffweave', ...visibleCode, ''].join('\n'));

    await snareToggle.press('Space');
    const edited = await downloadFile(page, exportCode, 'staffweave-drum-loop.txt');
    expect(edited.toString()).toContain('\n$: s("~ sd")\n');
  });

  test('exports the selected Marimba Melody with the kept beat', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Baue einen Beat' }).press('Enter');
    const drums = page.getByRole('region', { name: 'Baue einen Beat' });
    await drums.getByRole('button', { name: 'Behalten', exact: true }).press('Enter');
    await drums.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button', { name: 'Katze' }).press('Enter');
    const cat = drums.getByRole('group', { name: 'Gespeicherte Beats' }).getByRole('button', { name: 'Katze' });
    await expect(cat).toHaveAttribute('aria-pressed', 'true');

    const exportSound = drums.getByRole('button', { name: 'Klang exportieren' });
    const filename = 'staffweave-drum-loop-cat.wav';
    const drum = readPcm(await downloadFile(page, exportSound, filename));
    await drums.getByRole('button', { name: 'Stopp', exact: true }).press('Enter');
    await drums.getByRole('radio', { name: 'Marimba' }).press('Space');
    const melody = drums.getByRole('checkbox', { name: 'Melodie' });
    await expect(melody).toBeEnabled();
    await melody.press('Space');
    const mixed = readPcm(await downloadFile(page, exportSound, filename));

    // The Marimba opens the second measure on D4, over the same kick.
    // Its fourth harmonic at about 1175 Hz helps distinguish it from the piano.
    function melodyLevel(frequency: number) {
      const start = Math.round(4 * beatSeconds * mixed.rate);
      const length = Math.round(mixed.rate * 0.040);
      let real = 0;
      let imaginary = 0;
      for (let frame = 0; frame < length; frame++) {
        const phase = 2 * Math.PI * frequency * frame / mixed.rate;
        const signal = mixed.sample(start + frame) - drum.sample(start + frame);
        real += signal * Math.cos(phase);
        imaginary += signal * Math.sin(phase);
      }
      return 2 * Math.hypot(real, imaginary) / length;
    }
    expect(melodyLevel(293.66)).toBeGreaterThan(0.20);
    expect(melodyLevel(1174.64)).toBeGreaterThan(0.09);
  });
});
