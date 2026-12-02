import { expect, test } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const drums = '$: s("bd ~ sd ~, hh*8")';
const melodyLabel = /^(Melody|Melodie)$/;
const drumLabel = /^(Drum|Trommel)$/;
const effectLabel = /^(Effect|Effekt)$/;
const undoLabel = /^(Undo|Rückgängig)$/;

test('learning-editor palette appends playable lines and inserts reverb before the Staff Band', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const palette = editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ });
  await palette.getByRole('button', { name: melodyLabel }).click();
  await expect(source.locator('.cm-line').filter({ hasText: melody })).toHaveCount(2);
  const chips = editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) [34]$/ });
  await expect(chips.first()).toHaveCSS('color', 'rgb(63, 208, 195)');
  await expect(chips.last()).toHaveCSS('color', 'rgb(244, 122, 176)');
  await palette.getByRole('button', { name: effectLabel }).click();
  await expect(source.locator('.cm-line').filter({ hasText: melody })).toHaveCount(1);
  await expect(source).toContainText(melody.replace('._staff()', '.room(0.5)._staff()'));
  await palette.getByRole('button', { name: drumLabel }).click();
  await expect(source.locator('.cm-line').last()).toHaveText(drums);
  await editor.getByRole('button', { name: undoLabel }).click();
  await expect(source).not.toContainText(drums);
  await editor.getByRole('button', { name: undoLabel }).click();
  await expect(source).not.toContainText('.room(');
});

test('learning-editor chip opens a localized sheet whose range edit is heard', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  const fixtures = [
    'setcpm(112/4)',
    '  $: note ( "c4" ) .s("sine") .gain(0.7) ._staff() // Keep this spacing and comment',
  ];
  await source.press('Control+a');
  await page.keyboard.insertText(fixtures.join('\n'));
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(262, -1);

  const chip = editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) 2$/ });
  const bounds = (await chip.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  await chip.click();
  const sheet = editor.getByRole('region', { name: /^(Melody, line|Melodie, Zeile) 2$/ });
  await expect(sheet).toBeVisible();
  const compact = page.viewportSize()!.width <= 680;
  const panel = (await sheet.boundingBox())!;
  const frame = (await editor.locator('.learning-editor-frame').boundingBox())!;
  if (compact) {
    await expect(sheet).toHaveCSS('position', 'fixed');
    await expect.poll(async () => {
      const currentChip = (await chip.boundingBox())!;
      const line = (await source.locator('.cm-line').nth(1).boundingBox())!;
      const currentSheet = (await sheet.boundingBox())!;
      return Math.max(currentChip.y + currentChip.height, line.y + line.height) - currentSheet.y;
    }).toBeLessThan(0);
  } else {
    expect(panel.x).toBeGreaterThanOrEqual(frame.x + frame.width);
  }
  await sheet.getByRole('button', { name: /^(Notes|Noten) c4$/ }).click();
  const notes = sheet.getByRole('textbox', { name: /^(Notes|Noten)$/ });
  await notes.fill('g4');
  await notes.press('Enter');
  await expect(source.locator('.cm-line').nth(1)).toHaveJSProperty('textContent', fixtures[1].replace('c4', 'g4'));
  await expect.poll(() => outputPitch(page), { timeout: 5000 }).toBeCloseTo(392, -1);

  await sheet.getByRole('button', { name: /^(Delete line|Zeile löschen)$/ }).click();
  await expect(chip).toHaveCount(0);
  await expect(source).not.toContainText('note (');
  await editor.getByRole('button', { name: undoLabel }).click();
  await expect(source.locator('.cm-line').nth(1)).toHaveText(fixtures[1].replace('c4', 'g4'));
  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
});

test('learning-editor typed chains remain blocks and raw lines keep their exact text', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  const fixtures = [
    '$: note("c4").s("sine").orbit(1).transpose(-2)',
    '$: s("bd").duckorbit(1).duckattack(0.2).duckdepth(1)',
    '$: note("<[36 c2] [g2 ~]>").s("sine")',
    '  $:  note("c4") .rev() // Leave as written',
    '$: note("c4").gain(0.5).gain(0.6)',
  ];
  await source.press('Control+a');
  await page.keyboard.insertText(fixtures.join('\n'));

  const first = /^(Melody, line|Melodie, Zeile) 1$/;
  await editor.getByRole('button', { name: first }).click();
  const melodySheet = editor.getByRole('region', { name: first });
  await expect(melodySheet.getByRole('button', { name: 'orbit 1' })).toBeVisible();
  await expect(melodySheet.getByRole('button', { name: 'transpose -2' })).toBeVisible();
  await melodySheet.getByRole('button', { name: /^(Turn Staff Band on|Notenband einschalten)$/ }).click();
  await expect(source.locator('.cm-line').first()).toHaveJSProperty('textContent', fixtures[0] + '._staff()');
  await melodySheet.getByRole('button', { name: /^(Turn Staff Band off|Notenband ausschalten)$/ }).click();
  await expect(source.locator('.cm-line').first()).toHaveJSProperty('textContent', fixtures[0]);
  await melodySheet.getByRole('button', { name: /^(Close|Schließen)$/ }).click();

  const second = /^(Drum, line|Trommel, Zeile) 2$/;
  await editor.getByRole('button', { name: second }).click();
  const drumSheet = editor.getByRole('region', { name: second });
  for (const field of ['duckorbit 1', 'duckattack 0.2', 'duckdepth 1']) {
    await expect(drumSheet.getByRole('button', { name: field, exact: true })).toBeVisible();
  }
  await drumSheet.getByRole('button', { name: /^(Close|Schließen)$/ }).click();
  await expect(editor.getByRole('button', { name: /^(Bass, line|Bass, Zeile) 3$/ })).toBeVisible();

  const fourth = /^(Code, line|Code, Zeile) 4$/;
  await editor.getByRole('button', { name: fourth }).click();
  const rawSheet = editor.getByRole('region', { name: fourth });
  await expect(rawSheet.locator('pre')).toHaveJSProperty('textContent', fixtures[3]);
  await expect(rawSheet.getByRole('button', { name: /^(Add effect|Effekt hinzufügen)$/ })).toHaveCount(0);
  await expect(editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ }).getByRole('button', { name: effectLabel })).toBeDisabled();
  await expect(editor.getByRole('button', { name: /^(Code, line|Code, Zeile) 5$/ })).toBeVisible();
  await expect(source.locator('.cm-line').nth(3)).toHaveJSProperty('textContent', fixtures[3]);
});

declare global {
  interface Window {
    drumOutput: { cycle: number; renderCycle: number };
  }
}

test('learning-editor woven steps follow audible drum time and complex lines stay plain', async ({ page }) => {
  await page.addInitScript(() => {
    window.drumOutput = { cycle: 0, renderCycle: 0 };
    let firstOnset: number | undefined;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.buffer && when > 0) firstOnset ??= when;
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      const cps = 112 / 4 / 60;
      const audible = firstOnset === undefined ? 0 : firstOnset + window.drumOutput.cycle / cps;
      window.drumOutput.renderCycle = firstOnset === undefined ? 0 : (this.currentTime - firstOnset) * cps;
      return { contextTime: Math.max(0, Math.min(this.currentTime - 0.1, audible)), performanceTime: performance.now() };
    };
  });

  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  await source.press('Control+a');
  await page.keyboard.insertText([drums, '$: s("bd ~ sd ~")', '$: s("bd [~ [sd cp]]")', '$: s("bd").rev()'].join('\n'));
  const hats = editor.getByRole('img', { name: /^(Drum pattern, line|Trommelmuster, Zeile) 1$/ });
  const rhythm = editor.getByRole('img', { name: /^(Drum pattern, line|Trommelmuster, Zeile) 2$/ });
  const nested = editor.getByRole('img', { name: /^(Drum pattern, line|Trommelmuster, Zeile) 3$/ });
  const raw = editor.getByRole('img', { name: /^(Drum pattern, line|Trommelmuster, Zeile) 4$/ });
  await expect(hats.locator('[data-step][data-woven]')).toHaveCount(8);
  await expect(rhythm.locator('[data-step]:not([data-woven])')).toHaveCount(2);
  for (const plain of [nested, raw]) {
    await expect(plain).toBeVisible();
    await expect(plain.locator('[data-step]')).toHaveCount(0);
  }

  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => window.drumOutput.renderCycle)).toBeGreaterThan(0.35);
  await expect(hats.locator('[data-step][data-active]')).toHaveAttribute('data-step', '1');
  await expect(rhythm.locator('[data-step][data-active]')).toHaveAttribute('data-step', '1');
  await page.evaluate(() => { window.drumOutput.cycle = 0.26; });
  await expect(hats.locator('[data-step][data-active]')).toHaveAttribute('data-step', '3');
  await expect(rhythm.locator('[data-step][data-active]')).toHaveAttribute('data-step', '2');
  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
  await expect(hats.locator('[data-step][data-active]')).toHaveCount(0);
});
