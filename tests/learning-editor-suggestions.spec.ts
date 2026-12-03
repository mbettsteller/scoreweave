import { expect, test } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { drumOutputSteps, observeOutput } from './web-audio';

const bass = /^Bass$/;
const close = /^(Close|Schließen)$/;
const undo = /^(Undo|Rückgängig)$/;

test('learning-editor palette Bass follows the selected melody and falls back to C without a melody', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const palette = editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ });
  const addBass = palette.getByRole('button', { name: bass });
  const firstMelody = '$: note("<[c4 f4] [f4 c4]>").s("sine")';
  const secondMelody = '$: note("<[62 65] [69 62]>").s("sine").transpose(2)';
  await source.press('Control+a');
  await page.keyboard.insertText([firstMelody, secondMelody].join('\n'));
  const secondChip = /^(Melody, line|Melodie, Zeile) 2$/;
  await editor.getByRole('button', { name: secondChip }).click();
  await expect(addBass).toBeVisible({ timeout: 2000 });
  await addBass.click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("<e2 b2>").s("triangle")');
  await editor.getByRole('button', { name: undo }).click();
  await expect(source.locator('.cm-line').nth(1)).toHaveText(secondMelody);
  await expect(source).not.toContainText('.s("triangle")');

  await source.press('Control+a');
  await page.keyboard.insertText('$: s("bd")');
  const drumChip = /^(Drum, line|Trommel, Zeile) 1$/;
  await editor.getByRole('button', { name: drumChip }).click();
  await editor.getByRole('region', { name: drumChip }).getByRole('button', { name: close }).click();
  await addBass.click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("c2").s("triangle")');
});

test('learning-editor palette Bass follows the first melody in source order when the selected line is a drum', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText(['$: note("~ d4")', '$: note("e4")', '$: s("bd")'].join('\n'));
  await editor.getByRole('button', { name: /^(Drum, line|Trommel, Zeile) 3$/ }).click();
  await editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ }).getByRole('button', { name: bass }).click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("d2").s("triangle")');
});

test('learning-editor palette Bass follows the full cycle of a longer melody', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: note("<c4 d4 e4 f4 g4>")');
  await editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) 1$/ }).click();
  await editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ }).getByRole('button', { name: bass }).click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("<c2 d2 e2 f2 g2>").s("triangle")');
});

test('learning-editor palette Bass falls back to C when the only pitched line is a Bass block with Staff Band', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: note("g2")._staff()');
  await editor.getByRole('button', { name: /^(Bass, line|Bass, Zeile) 1$/ }).click();
  await editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ }).getByRole('button', { name: bass }).click();
  await expect(source.locator('.cm-line').first()).toHaveText('$: note("g2")._staff()');
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("c2").s("triangle")');
});

const play = /^(Play|Abspielen)$/;
const stop = /^(Stop|Stopp)$/;
const take = /^(Take it|Übernehmen)$/;
const preview = /^Play | abspielen$/;
const transpose = /^(Transposition|Transponieren)$/;

test('learning-editor transposition temporarily replaces the melody, marks its changed number and undoes in one step', async ({ baseURL, context, page }) => {
  await observeOutput(page);
  const origin = new URL(baseURL!).origin;
  const outsideRequests: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) outsideRequests.push(url.href);
  });
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const melody = '$: note("b4").s("sine").gain(0.35).transpose(-2)._staff()';
  await source.press('Control+a');
  await page.keyboard.insertText(['setcpm(120)', melody, '$: note("a3").s("sine").gain(0.15)'].join('\n'));
  const playButton = editor.getByRole('button', { name: play, exact: true });
  await expect(playButton).toBeEnabled();
  await context.route('**/*', route => route.abort());
  await context.setOffline(true);
  await playButton.click();
  const level = (hz: number) => page.evaluate(hz => window.outputLevelNear!(hz), hz);
  await expect.poll(() => level(440), { intervals: [20, 40] }).toBeGreaterThan(-40);
  const backingLevel = await level(220);
  const chip = /^(Melody, line|Melodie, Zeile) 2$/;
  await editor.getByRole('button', { name: chip }).click();
  const proposal = editor.getByRole('region', { name: chip }).getByRole('article', { name: transpose });
  await expect(proposal).toBeVisible({ timeout: 2000 });
  await proposal.getByRole('button', { name: preview }).click();
  await expect.poll(() => page.evaluate(backingLevel => {
    const level = window.outputLevelNear!;
    return level(466.16) > -40 && level(440) < -55 && level(220) > backingLevel - 4;
  }, backingLevel), { intervals: [20, 40] }).toBe(true);
  await expect(source.locator('.cm-line').nth(1)).toHaveText(melody);
  await expect.poll(() => level(440), { intervals: [20, 40] }).toBeGreaterThan(-40);

  await proposal.getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').nth(1)).toHaveText(melody.replace('-2', '-1'));
  await expect(source.locator('.learning-suggestion-change')).toHaveText('-1');
  await expect(editor.getByRole('button', { name: chip })).toBeVisible();
  await expect(editor.getByText(/up one semitone|einen Halbton nach oben/)).toBeVisible();
  await expect.poll(() => level(466.16), { intervals: [20, 40] }).toBeGreaterThan(-40);

  await editor.getByRole('button', { name: undo }).click();
  await expect(source.locator('.cm-line').nth(1)).toHaveText(melody);
  await expect(source.locator('.learning-suggestion-change')).toHaveCount(0);
  await expect.poll(() => level(440), { intervals: [20, 40] }).toBeGreaterThan(-40);
  await editor.getByRole('button', { name: stop }).click();
  expect(outsideRequests).toEqual([]);
});

const hats = /^Hi-Hats$/;
const ducking = /^(Ducking|Absenken)$/;

test('drum tools follow evaluated variable references and bank aliases in the editor', async ({ page }) => {
  await page.route('**/sounds/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/tidal-drum-machines.json')) {
      return route.fulfill({ json: { RolandTR909_bd: 'RolandTR909/kick.wav', RolandTR909_sd: 'RolandTR909/snare.wav' } });
    }
    if (path.endsWith('/tidal-drum-machines-alias.json')) return route.fulfill({ json: { RolandTR909: ['tr909'] } });
    return route.fulfill({ json: {} });
  });
  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('button', { name: play })).toBeEnabled();
  const source = editor.getByRole('textbox');
  const code = [
    '$: note("c4").s("sine")',
    'const drums = s("sbd!4")',
    '  $: drums // preserve the reference',
    `$: s("bd!4, sd").bank('tr909') // preserve the bank`,
    '$: s("triangle")',
  ];
  await source.press('Control+a');
  await page.keyboard.insertText(code.join('\n'));

  for (const number of [3, 4]) {
    await expect(editor.getByRole('img', { name: new RegExp(`^(Drum pattern, line|Trommelmuster, Zeile) ${number}$`) })).toBeVisible();
  }
  await expect(editor.getByRole('img', { name: /^(Drum pattern, line|Trommelmuster, Zeile) 5$/ })).toHaveCount(0);

  const variable = /^(Code, line|Code, Zeile) 3$/;
  await editor.getByRole('button', { name: variable }).click();
  const variableSheet = editor.getByRole('region', { name: variable });
  await expect(variableSheet.locator('pre')).toHaveJSProperty('textContent', code[2]);
  await variableSheet.getByRole('article', { name: hats }).getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').nth(2)).toHaveJSProperty('textContent', code[2]);
  await expect(source.locator('.cm-line').last()).toHaveText('$: s("[~ hh]*4")');

  const bank = /^(Drum, line|Trommel, Zeile) 4$/;
  await editor.getByRole('button', { name: bank }).click();
  const bankSheet = editor.getByRole('region', { name: bank });
  await expect(bankSheet.getByRole('article', { name: hats })).toBeVisible();
  await bankSheet.getByRole('article', { name: ducking }).getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').nth(3)).toHaveText(`$: s("bd!4").bank('tr909').duckorbit(2).duckattack(0.2).duckdepth(1) // preserve the bank`);
  await expect(source.locator('.cm-line').nth(4)).toHaveText(`$: s("sd").bank('tr909')`);
});

test('learning-editor hi-hats preview adds offbeats around the kick and places steady eighths against a shifted kick', async ({ page }) => {
  await observeOutput(page, 'audible');
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const drums = '$: s("bd ~ bd ~").gain(0.01)';
  await source.press('Control+a');
  await page.keyboard.insertText(['setcpm(120)', drums].join('\n'));
  await expect(editor.getByRole('button', { name: play })).toBeEnabled();
  const chip = /^(Drum, line|Trommel, Zeile) 2$/;
  const openSheet = () => editor.getByRole('button', { name: chip }).click();
  const proposal = editor.getByRole('region', { name: chip }).getByRole('article', { name: hats });
  await openSheet();
  await expect(proposal).toBeVisible({ timeout: 2000 });
  await proposal.getByRole('button', { name: preview }).click();
  // Capture the short hi-hat attack from the output rather than polling analyser windows.
  const [attack] = await drumOutputSteps(page, 0, 1, 16);
  expect(attack.rms).toBeGreaterThan(0.01);
  await expect(source.locator('.cm-line').nth(1)).toHaveText(drums);
  await expect(source).not.toContainText('hh');
  await expect(editor.getByRole('button', { name: play })).toBeVisible();
  await proposal.getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: s("[~ hh]*4")');

  await source.press('Control+a');
  await page.keyboard.insertText('setcpm(120)\n$: s("~ bd ~ ~ ~ ~ ~ ~")');
  await openSheet();
  await proposal.getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: s("hh*8")');
});

test('learning-editor ducking gives the melody a free orbit and keeps the snare and hi-hats on their own line', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const melody = '$: note("b5").s("sine").gain(0.45).orbit(0)._staff()';
  const drums = '$: s("bd ~ sd ~, hh*8").gain(0.06) // keep the drums';
  const backing = '$: note("a3").s("sine").gain(0.10).orbit(2)';
  await source.press('Control+a');
  await page.keyboard.insertText([melody, drums, backing].join('\n'));
  const drumChip = /^(Drum, line|Trommel, Zeile) 2$/;
  await editor.getByRole('button', { name: drumChip }).click();
  const proposal = editor.getByRole('region', { name: drumChip }).getByRole('article', { name: ducking });
  await expect(proposal).toBeVisible({ timeout: 2000 });
  await expect(editor.getByRole('button', { name: play })).toBeEnabled();
  await proposal.getByRole('button', { name: preview }).click();
  const levels = await page.evaluate(async () => {
    const level = window.outputLevelNear!;
    const relativeLevels: { time: number; level: number }[] = [];
    let onset: number | undefined;
    const end = performance.now() + 1900;
    while (performance.now() < end) {
      const backing = level(220);
      if (backing > -60) onset ??= performance.now();
      if (onset !== undefined) relativeLevels.push({ time: performance.now() - onset, level: level(987.77) - backing });
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    function levelsBetween(from: number, to: number) {
      return relativeLevels.filter(sample => sample.time >= from && sample.time <= to).map(sample => sample.level);
    }
    return { kick: levelsBetween(50, 105), hat: levelsBetween(305, 420), snare: levelsBetween(1110, 1235) };
  });
  expect(levels.kick.length).toBeGreaterThan(0);
  expect(Math.min(...levels.kick)).toBeLessThan(0);
  for (const later of [levels.hat, levels.snare]) {
    expect(later.length).toBeGreaterThan(0);
    expect(Math.min(...later)).toBeGreaterThan(6);
  }
  await expect(source.locator('.cm-line').nth(1)).toHaveText(drums);
  await editor.getByRole('button', { name: stop }).click();
  await proposal.getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').nth(0)).toHaveText(melody.replace('.orbit(0)', '.orbit(3)'));
  await expect(source.locator('.cm-line').nth(1))
    .toHaveText('$: s("bd ~ ~ ~").gain(0.06).duckorbit(3).duckattack(0.2).duckdepth(1) // keep the drums');
  await expect(source.locator('.cm-line').nth(2)).toHaveText('$: s("~ ~ sd ~, hh*8").gain(0.06)');
  await expect(source.locator('.cm-line').nth(3)).toHaveText(backing);
  const marks = (await source.locator('.learning-suggestion-change').allTextContents()).join('');
  for (const change of ['3', 'bd ~ ~ ~', '.duckorbit(3).duckattack(0.2).duckdepth(1)', '~ ~ sd ~, hh*8']) expect(marks).toContain(change);
  await expect(editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) 1$/ })).toBeVisible();
  for (const line of [2, 3]) {
    await expect(editor.getByRole('button', { name: new RegExp(`^(Drum, line|Trommel, Zeile) ${line}$`) })).toBeVisible();
  }
  await editor.getByRole('button', { name: undo }).click();
  await expect(source.locator('.cm-line').nth(0)).toHaveText(melody);
  await expect(source.locator('.cm-line').nth(1)).toHaveText(drums);
  await expect(source.locator('.cm-line').nth(2)).toHaveText(backing);
  await expect(source.locator('.learning-suggestion-change')).toHaveCount(0);
});

test('learning-editor bass preview follows both measures of the running melody without writing code', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const melody = '$: note("<c4 g4>").s("sine").gain(0.35)';
  await source.press('Control+a');
  await page.keyboard.insertText(['setcpm(120)', melody].join('\n'));
  await editor.getByRole('button', { name: play }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(392)), { intervals: [20, 40] }).toBeGreaterThan(-40);
  const chip = /^(Melody, line|Melodie, Zeile) 2$/;
  await editor.getByRole('button', { name: chip }).click();
  const proposal = editor.getByRole('region', { name: chip }).getByRole('article', { name: bass });
  await proposal.getByRole('button', { name: preview }).click();
  const heard = await page.evaluate(async () => {
    const level = window.outputLevelNear!;
    const beats = new Set<string>();
    const end = performance.now() + 2100;
    while (performance.now() < end && beats.size < 2) {
      if (level(261.63) > -40 && level(65.41) > -42 && level(98) < -55) beats.add('C');
      if (level(392) > -40 && level(98) > -42 && level(65.41) < -55) beats.add('G');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return [...beats].sort();
  });
  expect(heard).toEqual(['C', 'G']);
  await expect(source).not.toContainText('triangle');
  await proposal.getByRole('button', { name: take }).click();
  await expect(source.locator('.cm-line').last()).toHaveText('$: note("<c2 g2>").s("triangle")');
  await editor.getByRole('button', { name: stop }).click();
});
