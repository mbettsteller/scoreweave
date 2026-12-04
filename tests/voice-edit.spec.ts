import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeOutput } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

test('edits a kept Voice Sound in place and reloads with the shorter echo', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const cat = page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });
  const edit = button('Edit');
  const start = page.getByRole('slider', { name: 'Start of sound' });
  const end = page.getByRole('slider', { name: 'End of sound' });
  const effect = page.getByRole('group', { name: 'Effect' });

  await button('My voice').press('Space');
  await button('Use it').press('Space');
  await button('Stop').press('Space');
  await button('Keep my voice on this device').press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await expect(cat).toHaveAttribute('aria-pressed', 'true');
  await edit.press('Enter');
  await expect(button('Again')).toBeHidden();
  await expect(button('Use it')).toBeHidden();
  await expect(effect.getByRole('button', { pressed: true })).toHaveText('None');
  const originalStart = Number(await start.getAttribute('aria-valuenow'));
  const originalEnd = Number(await end.getAttribute('aria-valuenow'));
  await start.press('End');
  const shortStart = Number(await start.getAttribute('aria-valuenow'));
  expect(shortStart).toBeGreaterThan(originalStart + 0.8);
  expect(originalEnd - shortStart).toBeCloseTo(0.1, 3);
  await button('Echo').press('Space');
  await expect(effect.getByRole('button', { pressed: true })).toHaveText('Echo');

  await expect(page.getByText('Changes saved', { exact: true })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button('Export').press('Enter'),
  ]);
  expect(download.suggestedFilename()).toBe('staffweave-voice-cat.wav');
  const wav = await readFile(await download.path());
  const sampleRate = wav.readUInt32LE(24);
  expect(wav.readUInt32LE(40) / 2 / sampleRate).toBeCloseTo(0.7, 2);

  // Both edits must survive leaving the page with the panel still open.
  await page.reload();
  await openInstrumentDemo(page);
  await expect(edit).toBeHidden();
  const listen = page.evaluate(async () => {
    const outputLevel = window.outputLevel!;
    const frame = () => new Promise(resolve => setTimeout(resolve, 8));
    const deadline = performance.now() + 1000;
    while (outputLevel() < 0.12 && performance.now() < deadline) await frame();
    const onset = performance.now();
    let firstGap = Infinity;
    let echo = 0;
    let afterTail = 0;
    while (performance.now() - onset < 1050) {
      const elapsed = performance.now() - onset;
      const level = outputLevel();
      if (elapsed > 125 && elapsed < 180) firstGap = Math.min(firstGap, level);
      if (elapsed > 215 && elapsed < 275) echo = Math.max(echo, level);
      if (elapsed > 800) afterTail = Math.max(afterTail, level);
      await frame();
    }
    return { firstGap, echo, afterTail };
  });
  await cat.press('Space');
  await edit.press('Enter');
  await expect(edit).toHaveAttribute('aria-expanded', 'true');
  await expect(start).toHaveAttribute('aria-valuenow', String(shortStart));
  await expect(end).toHaveAttribute('aria-valuenow', String(originalEnd));
  await expect(effect.getByRole('button', { pressed: true })).toHaveText('Echo');
  await expect.poll(() => page.evaluate(() => window.voiceMicrophoneTracks?.length)).toBe(0);
  await expect(button('Keep my voice on this device')).toBeHidden();

  const heard = await listen;
  expect(heard.firstGap).toBeLessThan(0.01);
  expect(heard.echo).toBeGreaterThan(0.08);
  expect(heard.afterTail).toBeLessThan(0.01);
});

test.describe('German kept Voice Sound editing', () => {
  test.use({ locale: 'de-DE' });

  test('keeps the Melody playing and hears the edited effect on the next note', async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const currentNote = page.locator('#demo-staff [data-active]');
    const edit = button('Bearbeiten');
    const start = page.getByRole('slider', { name: 'Anfang des Klangs' });
    const effect = page.getByRole('group', { name: 'Effekt' });

    await button('Meine Stimme').press('Space');
    await button('Verwenden').press('Space');
    await button('Stopp').press('Space');
    await button('Meine Stimme auf diesem Gerät behalten').press('Space');
    await page.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button', { name: 'Katze' }).press('Space');
    await expect(page.getByRole('group', { name: 'Gespeicherte Stimmen' }).getByRole('button', { name: 'Katze' }))
      .toHaveAttribute('aria-pressed', 'true');

    await button('Abspielen').press('Space');
    await expect(currentNote).toHaveAttribute('data-note', '1');
    await edit.press('Enter');
    await start.press('End');
    await expect(page.getByText('Änderungen gespeichert')).toBeVisible();

    // Start measuring on beat six so we see the transition into seven before editing.
    await page.waitForFunction(() => document.querySelector('#demo-staff [data-note="6"][data-active]') !== null);
    const listen = page.evaluate(async () => {
      let peakD4 = -Infinity;
      let trimmed = false;
      let robotSideband = -Infinity;
      const deadline = performance.now() + 3500;
      while (performance.now() < deadline) {
        const note = document.querySelector<HTMLElement>('#demo-staff [data-active]')?.dataset.note;
        if (note === '7') {
          const d4 = window.outputLevelNear!(294);
          peakD4 = Math.max(peakD4, d4);
          // Compare the drop within the gate against the note's own peak because
          // the accompaniment can still contribute energy at the same frequency.
          trimmed ||= peakD4 > -35 && peakD4 - d4 > 28;
        }
        if (note === '8') {
          // The F4 Melody note is modulated by Robot at 55 Hz.
          robotSideband = Math.max(robotSideband, window.outputLevelNear!(404));
        }
        await new Promise(resolve => setTimeout(resolve, 8));
      }
      return { trimmed, robotSideband };
    });
    await page.waitForFunction(() => document.querySelector('#demo-staff [data-note="7"][data-active]') !== null);
    await effect.getByRole('button', { name: 'Roboter' }).press('Space');
    await expect(currentNote).toHaveAttribute('data-note', '7');
    const heard = await listen;
    expect(heard.trimmed).toBe(true);
    expect(heard.robotSideband).toBeGreaterThan(-44);

    await edit.press('Enter');
    await expect(edit).toHaveAttribute('aria-expanded', 'false');
    await expect(start).toBeHidden();
  });
});

test('keeps both the trim and the effect when two tabs edit the same Voice Sound', async ({ page, context }) => {
  await installVoiceMicrophone(page);
  await gotoInstrumentDemo(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const cat = page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });

  await button('My voice').press('Space');
  await button('Use it').press('Space');
  await button('Stop').press('Space');
  await button('Keep my voice on this device').press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await button('Edit').press('Enter');

  const other = await context.newPage();
  await gotoInstrumentDemo(other);
  await other.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' }).press('Space');
  await other.getByRole('button', { name: 'Edit', exact: true }).press('Enter');

  await page.bringToFront();
  const start = page.getByRole('slider', { name: 'Start of sound' });
  await start.press('End');
  const shortenedStart = Number(await start.getAttribute('aria-valuenow'));
  expect(shortenedStart).toBeGreaterThan(1);
  await expect(page.getByText('Changes saved', { exact: true })).toBeVisible();

  await other.bringToFront();
  await other.getByRole('button', { name: 'Echo', exact: true }).press('Space');
  await expect(other.getByText('Changes saved', { exact: true })).toBeVisible();

  await page.bringToFront();
  await page.reload();
  await openInstrumentDemo(page);
  await cat.press('Space');
  await button('Edit').press('Enter');
  await expect(start).toHaveAttribute('aria-valuenow', String(shortenedStart));
  await expect(button('Echo')).toHaveAttribute('aria-pressed', 'true');
});

test('a stale editor cannot overwrite a Voice Sound kept under the same picture in another tab', async ({ page, context }) => {
  await installVoiceMicrophone(page);
  await gotoInstrumentDemo(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const cat = page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });

  await button('My voice').press('Space');
  await button('Use it').press('Space');
  await button('Stop').press('Space');
  await button('Keep my voice on this device').press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await button('Edit').press('Enter');

  const other = await context.newPage();
  await installVoiceMicrophone(other);
  await gotoInstrumentDemo(other);
  const otherButton = (name: string) => other.getByRole('button', { name, exact: true });
  const otherCat = other.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });
  await otherCat.press('Space');
  await otherButton('Delete').press('Space');
  await otherButton('Yes').press('Space');
  await expect(otherCat).toBeHidden();
  await otherButton('My voice').press('Space');
  await otherButton('Use it').press('Space');
  await otherButton('Stop').press('Space');
  await otherButton('Keep my voice on this device').press('Space');
  await other.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await expect(otherCat).toHaveAttribute('aria-pressed', 'true');

  await page.bringToFront();
  await button('Echo').press('Space');
  await expect(page.getByText("Couldn't save the changes on this device")).toBeVisible();
  await page.reload();
  await openInstrumentDemo(page);
  await cat.press('Space');
  await button('Edit').press('Enter');
  const effect = page.getByRole('group', { name: 'Effect' });
  await expect(effect.getByRole('button', { pressed: true })).toHaveText('None');
  await expect(page.getByRole('group', { name: 'Kept voices' }).getByRole('button')).toHaveCount(1);
});
