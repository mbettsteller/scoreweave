import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function downloadTune(page: Page, button: Locator) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button.press('Enter', { timeout: 2000 }),
  ]);
  expect(download.suggestedFilename()).toBe('staffweave-tune.wav');
  return readFile(await download.path());
}

test('exports and shows two Measures of the Tune displayed during Before', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await tune.getByRole('switch', { name: 'Measure 1, beat 1, C4' }).press('Space');
  const before = tune.getByRole('button', { name: 'Before', exact: true });
  await before.press('Enter');
  const code = tune.getByRole('region', { name: 'Strudel code' }).locator('code');
  const exportSound = tune.getByRole('button', { name: 'Export sound' });
  const wav = await downloadTune(page, exportSound);
  await expect(before).toHaveAttribute('aria-pressed', 'true');

  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
  expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ');
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(wav.toString('ascii', 36, 40)).toBe('data');
  expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  const rate = wav.readUInt32LE(24);
  expect(rate).toBeGreaterThan(0);
  expect((wav.length - 44) / 2).toBe(Math.round(8 * 60 / 112 * rate));

  const secondBeat = 44 + 2 * Math.round(60 / 112 * rate);
  expect(wav.subarray(44, secondBeat).some(byte => byte !== 0)).toBe(true);
  expect(wav.subarray(secondBeat).some(byte => byte !== 0)).toBe(true);
  await expect(code).toHaveText('$: note("<[c4 c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()');

  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expect(code).toHaveText('$: note("<[~ c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()');
  const edited = await downloadTune(page, exportSound);
  expect(edited.subarray(44, secondBeat).every(byte => byte === 0)).toBe(true);
});

const chosenDrumCode = '$: s("bd*4")\n_$: s("~ sd")\n$: s("hh*8")\n$: s("~ ~ ~ cp")';

async function pasteCode(page: Page) {
  const target = await page.evaluateHandle(() => document.body.appendChild(document.createElement('textarea')));
  await target.focus();
  await page.keyboard.press('Control+V');
  const text = await target.evaluate(element => element.value);
  await target.evaluate(element => element.remove());
  return text.replaceAll('\r\n', '\n');
}

async function keepDrumLoop(page: Page, drumCode: string) {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles({
    name: 'drums.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(drumCode),
  });
  await drums.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Cat' })).toBeVisible();

  await page.reload();
  await openInstrumentDemo(page);
}

async function openTuneWithDrumsAndVoice(page: Page, drumCode = chosenDrumCode) {
  await installVoiceMicrophone(page);
  await keepDrumLoop(page, drumCode);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).click();
  await demo.getByRole('button', { name: 'Use it' }).click();
  await demo.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expect(tune.getByRole('radio', { name: 'Cat' })).toBeEnabled();

  return tune;
}

test('copies the selected Tune code with a piano roll and the chosen Drum Loop', async ({ page, browserName }) => {
  await keepDrumLoop(page, chosenDrumCode);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  const code = tune.getByRole('region', { name: 'Strudel code' }).locator('code');
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await tune.getByRole('radio', { name: 'Marimba' }).check();
  await tune.getByRole('radio', { name: 'Cat' }).check();
  const melody = '$: note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("marimba")';
  await expect.poll(() => code.textContent()).toBe(`${melody}._staff()\n${chosenDrumCode}`);

  await code.click();
  await code.evaluate((element, useCopyCommand) => {
    window.getSelection()!.selectAllChildren(element);
    // Headless Linux WebKit has no Copy shortcut for read-only selections.
    if (useCopyCommand) document.addEventListener('keydown', () => document.execCommand('copy'), { once: true });
  }, browserName === 'webkit');
  await page.keyboard.press('Control+C');
  expect(await pasteCode(page)).toBe(`${melody}._pianoroll()\n${chosenDrumCode}`);
});

test('copies a Tune written for My voice with stock piano and the same melody', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-write']);
  const tune = await openTuneWithDrumsAndVoice(page);
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await tune.getByRole('radio', { name: 'My voice' }).check();
  await tune.getByRole('radio', { name: 'Cat' }).check();
  const panel = tune.getByRole('region', { name: 'Strudel code' });
  const code = panel.locator('code');
  await expect(code).toContainText('note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("my_voice")._staff()');

  const portable = '$: note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("piano")._pianoroll()';
  await panel.getByRole('button', { name: 'Copy code' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Code copied.' })).toBeVisible();
  expect(await pasteCode(page)).toBe(portable + '\n' + chosenDrumCode);

  await code.click();
  await code.evaluate((element, useCopyCommand) => {
    window.getSelection()!.selectAllChildren(element);
    if (useCopyCommand) document.addEventListener('keydown', () => document.execCommand('copy'), { once: true });
  }, browserName === 'webkit');
  await page.keyboard.press('Control+C');
  expect(await pasteCode(page)).toBe(portable + '\n' + chosenDrumCode);
});

test('shows the edited Tune as Strudel code with every instrument and optional Drum Loop', async ({ page }) => {
  const tune = await openTuneWithDrumsAndVoice(page);
  const panel = tune.getByRole('region', { name: 'Strudel code' });
  const code = panel.locator('code');
  await expect(code).toHaveText('$: note("<[c4 c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()');
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await tune.getByRole('button', { name: 'Measure 1, beat 3, C4' }).press('Space');
  await tune.getByRole('button', { name: 'Move note up' }).press('Space');
  const instruments = [
    ['Piano', 'piano'],
    ['Marimba', 'marimba'],
    ['My voice', 'my_voice'],
  ];
  for (const [label, sound] of instruments) {
    const melody = `$: note("<[c4 ~ d4 c4] [c4 c4 c4 c4]>").s("${sound}")._staff()`;
    await tune.getByRole('radio', { name: label, exact: true }).press('Space');
    await tune.getByRole('radio', { name: 'No drums' }).press('Space');
    await expect(code).toHaveText(melody);
    await tune.getByRole('radio', { name: 'Cat' }).press('Space');
    await expect.poll(() => code.textContent()).toBe(melody + '\n' + chosenDrumCode);
  }
  expect(await code.evaluate(element => element instanceof HTMLElement && element.isContentEditable)).toBe(false);
  await expect(tune.getByRole('button', { name: 'Export code' })).toHaveCount(0);
});

function wavPeak(wav: Buffer, beat: number, frequency: number) {
  const rate = wav.readUInt32LE(24);
  const first = Math.round(beat * 60 / 112 * rate);
  const length = Math.round(rate * 0.04);
  let real = 0;
  let imaginary = 0;
  for (let frame = 0; frame < length; frame++) {
    const sample = wav.readInt16LE(44 + 2 * (first + frame)) / 32768;
    const phase = 2 * Math.PI * frequency * frame / rate;
    const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * frame / length);
    real += sample * window * Math.cos(phase);
    imaginary += sample * window * Math.sin(phase);
  }
  return 4 * Math.hypot(real, imaginary) / length;
}

test('renders the chosen instrument and repeats the Drum Loop in the exported WAV', async ({ page }) => {
  const tune = await openTuneWithDrumsAndVoice(page);
  await tune.getByRole('switch', { name: 'Measure 1, beat 1, C4' }).press('Space');
  await tune.getByRole('switch', { name: 'Measure 2, beat 1, C4' }).press('Space');
  await tune.getByRole('button', { name: 'Measure 1, beat 2, C4' }).press('Space');
  const up = tune.getByRole('button', { name: 'Move note up' });
  for (let step = 0; step < 4; step++) await up.press('Space');
  const exportSound = tune.getByRole('button', { name: 'Export sound' });
  const piano = await downloadTune(page, exportSound);
  await tune.getByRole('radio', { name: 'Marimba' }).press('Space');
  const marimba = await downloadTune(page, exportSound);
  await tune.getByRole('radio', { name: 'My voice' }).press('Space');
  const voice = await downloadTune(page, exportSound);
  for (const wav of [piano, marimba, voice]) {
    expect(wavPeak(wav, 1, 392)).toBeGreaterThan(0.02);
    expect(wavPeak(wav, 1, 261.63)).toBeLessThan(wavPeak(wav, 1, 392));
  }
  expect(marimba.equals(piano)).toBe(false);
  // The test microphone supplies a sine wave, unlike the two other instruments.
  expect(wavPeak(voice, 1, 392)).toBeGreaterThan(8 * wavPeak(voice, 1, 784));
  expect(voice.equals(marimba)).toBe(false);

  await tune.getByRole('radio', { name: 'Cat' }).press('Space');
  const mixed = await downloadTune(page, exportSound);
  for (const downbeat of [0, 4]) {
    expect(wavPeak(voice, downbeat, 70)).toBe(0);
    expect(wavPeak(mixed, downbeat, 70)).toBeGreaterThan(0.03);
  }
  expect(wavPeak(mixed, 1, 392)).toBeGreaterThan(0.02);
});

test('exports a Voice Sound with four clap lines below clipping', async ({ page }) => {
  const fourClaps = Array.from({ length: 4 }, () => '$: s("cp ~ ~ ~")').join('\n');
  const tune = await openTuneWithDrumsAndVoice(page, fourClaps);
  await tune.getByRole('radio', { name: 'My voice' }).check();
  const exportSound = tune.getByRole('button', { name: 'Export sound' });
  const voice = await downloadTune(page, exportSound);
  await tune.getByRole('radio', { name: 'Cat' }).check();
  const mixed = await downloadTune(page, exportSound);

  let peak = 0;
  for (let offset = 44; offset < mixed.length; offset += 2) {
    peak = Math.max(peak, Math.abs(mixed.readInt16LE(offset)));
  }
  expect(peak).toBeLessThan(32767);
  expect(wavPeak(mixed, 1, 261.63)).toBeGreaterThan(0.15);
  expect(mixed.equals(voice)).toBe(false);
});

test.describe('German touch controls', () => {
  test.use({ locale: 'de-DE', hasTouch: true });

  test('copies the current Tune as portable Strudel code', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-write']);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    await tune.getByRole('button', { name: 'Stopp', exact: true }).tap();
    await tune.getByRole('switch', { name: 'Takt 1, Schlag 1, C4' }).tap();
    const panel = tune.getByRole('region', { name: 'Strudel-Code' });
    const melody = '$: note("<[~ c4 c4 c4] [c4 c4 c4 c4]>").s("piano")';
    await expect(panel.locator('code')).toHaveText(`${melody}._staff()`);
    await panel.getByRole('button', { name: 'Code kopieren' }).tap();
    await expect(panel.getByRole('status').filter({ hasText: 'Code kopiert.' })).toBeVisible();
    expect(await pasteCode(page)).toBe(`${melody}._pianoroll()`);
  });

  test('shows Strudel code and downloads a WAV', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    await tune.getByRole('switch', { name: 'Takt 1, Schlag 1, C4' }).tap();
    await expect(tune.getByRole('region', { name: 'Strudel-Code' }).locator('code'))
      .toHaveText('$: note("<[~ c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()');
    const download = page.waitForEvent('download');
    await tune.getByRole('button', { name: 'Klang exportieren' }).tap();
    expect((await download).suggestedFilename()).toBe('staffweave-tune.wav');
  });
});
