import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function recordVoice(page: Page) {
  await page.getByRole('button', { name: 'My voice', exact: true }).click();
  await page.getByRole('button', { name: 'Use it', exact: true }).click();
}

test('keeps a Voice Sound under a picture, reloads on Piano, and can preview or delete it', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const voice = page.getByRole('button', { name: 'My voice', exact: true });
  const keep = page.getByRole('button', { name: 'Keep my voice on this device' });
  const picker = page.getByRole('group', { name: 'Choose a picture' });
  const sounds = page.getByRole('group', { name: 'Kept voices' });
  const cat = sounds.getByRole('button', { name: 'Cat' });
  const remove = page.getByRole('button', { name: 'Delete', exact: true });

  await recordVoice(page);
  await keep.press('Space');
  await expect(picker.getByRole('button')).toHaveCount(12);
  await picker.getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(cat).toHaveAttribute('aria-pressed', 'true');
  await expect(keep).toBeHidden();

  await page.reload();

  await openInstrumentDemo(page);
  await expect(page.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await expect(voice).toHaveAttribute('aria-pressed', 'false');
  await expect(cat).toHaveAttribute('aria-pressed', 'false');
  await expect(remove).toBeHidden();
  await cat.press('Space');
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Math.abs(await outputPitch(page) - 262), {
    intervals: [16, 32], timeout: 700,
  }).toBeLessThan(8);

  page.on('dialog', () => { throw new Error('Delete opened a browser dialog'); });
  await remove.click();
  const confirm = page.getByRole('group', { name: 'Really delete?' });
  await confirm.getByRole('button', { name: 'No' }).click();
  await expect(cat).toHaveAttribute('aria-pressed', 'true');
  await remove.click();
  await confirm.getByRole('button', { name: 'Yes' }).click();
  await expect(cat).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await expect(keep).toBeHidden();
  await page.reload();
  await openInstrumentDemo(page);
  await expect(cat).toBeHidden();
});

test('chooses a kept Voice Sound during the Melody and returns to Piano on the next onset after deletion', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const voice = page.getByRole('button', { name: 'My voice', exact: true });
  const cat = page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' });
  const active = page.locator('#demo-staff [data-active]');
  const piano = page.getByRole('radio', { name: 'Piano' });
  const pianoArt = page.getByRole('img', { name: 'Piano' });

  await recordVoice(page);
  await page.getByRole('button', { name: 'Keep my voice on this device' }).press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Space');
  await expect(cat).toBeVisible();
  await page.reload();
  await openInstrumentDemo(page);

  await page.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  await cat.press('Space');
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await expect(active).toHaveAttribute('data-note', '1');
  await expect(active).toHaveAttribute('data-note', '7');
  // The one-shot C4 preview has ended. The loop must now sing the D4 of note 7.
  await expect.poll(async () => Math.abs(await outputPitch(page) - 294), {
    intervals: [16, 32], timeout: 200,
  }).toBeLessThan(8);

  await page.getByRole('button', { name: 'Delete', exact: true }).press('Space');
  await page.getByRole('button', { name: 'Yes', exact: true }).press('Space');
  await expect(piano).toBeChecked();
  await expect(active).toHaveAttribute('data-note', '7');
  await expect(pianoArt).toBeHidden();
  await expect.poll(async () => {
    const currentNote = page.locator('#demo-staff [data-note="8"][data-active]');
    const pianoF = pianoArt.and(page.locator('[data-sounding="F4"]'));
    return await currentNote.count() === 1 && await pianoF.count() === 1;
  }, { intervals: [16, 32], timeout: 1000 }).toBe(true);
  await expect(cat).toBeHidden();
});

test('a failed write leaves the Voice Sound usable and the picture available for retry', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await page.addInitScript(() => {
    const add = IDBObjectStore.prototype.add;
    let fail = true;
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args);
      if (fail) {
        fail = false;
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
      }
      return request;
    };
  });
  await gotoInstrumentDemo(page);
  const keep = page.getByRole('button', { name: 'Keep my voice on this device' });
  const picker = page.getByRole('group', { name: 'Choose a picture' });
  const picture = picker.getByRole('button', { name: 'Cat' });
  const sounds = page.getByRole('group', { name: 'Kept voices' });

  await recordVoice(page);
  await keep.press('Space');
  await picture.press('Space');
  await expect(page.getByText("Couldn't keep it on this device")).toBeVisible();
  await expect(keep).toBeFocused();
  await expect(sounds).toBeHidden();

  await page.getByRole('button', { name: 'Stop', exact: true }).press('Space');
  await page.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect.poll(() => page.evaluate(() =>
    Math.abs(window.outputPitch!() - 262) < 8 && window.outputLevel!() > 0.2
  ), { intervals: [16, 32], timeout: 800 }).toBe(true);

  await keep.press('Enter');
  await expect(picker.getByRole('button')).toHaveCount(12);
  await picture.press('Enter');
  await expect(sounds.getByRole('button', { name: 'Cat' })).toBeVisible();
  await expect(keep).toBeHidden();
});

test.describe('German kept Voice Sounds', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('uses each picture once and detects a full Voice Sound collection even when another tab takes the last picture', async ({ page, context }) => {
    test.setTimeout(65_000);
    await installVoiceMicrophone(page);
    await gotoInstrumentDemo(page);
    const voice = page.getByRole('button', { name: 'Meine Stimme', exact: true });
    const newRecording = page.getByRole('button', { name: 'Neue Aufnahme' });
    const useIt = page.getByRole('button', { name: 'Verwenden' });
    const keep = page.getByRole('button', { name: 'Meine Stimme auf diesem Gerät behalten' });
    const picker = page.getByRole('group', { name: 'Wähle ein Bild' });
    const pictures = picker.getByRole('button');
    const sounds = page.getByRole('group', { name: 'Gespeicherte Stimmen' });
    const keptPictures = sounds.getByRole('button');

    for (let count = 0; count < 11; count++) {
      await (count === 0 ? voice : newRecording).tap();
      await useIt.tap();
      await keep.tap();
      await expect(pictures).toHaveCount(12 - count);
      if (count === 1) await expect(picker.getByRole('button', { name: 'Katze' })).toBeHidden();
      await pictures.first().tap();
      await expect(keptPictures).toHaveCount(count + 1);
      await expect(keep).toBeHidden();
    }

    await newRecording.tap();
    await useIt.tap();
    await keep.tap();
    await expect(pictures).toHaveCount(1);

    const other = await context.newPage();
    await installVoiceMicrophone(other);
    await gotoInstrumentDemo(other);
    await other.bringToFront();
    await other.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();
    await other.getByRole('button', { name: 'Verwenden' }).tap();
    await other.getByRole('button', { name: 'Meine Stimme auf diesem Gerät behalten' }).tap();
    const otherPictures = other.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button');
    await expect(otherPictures).toHaveCount(1);
    await otherPictures.first().tap();
    await expect(other.getByRole('group', { name: 'Gespeicherte Stimmen' }).getByRole('button')).toHaveCount(12);

    await page.bringToFront();
    await pictures.first().tap();
    await expect(page.getByText('Lösche eine Stimme, um eine neue zu behalten')).toBeVisible();
    await expect(picker).toBeHidden();
    await expect(keptPictures).toHaveCount(12);
    await keep.tap();
    await expect(picker).toBeHidden();
    await expect(page.getByText('Lösche eine Stimme, um eine neue zu behalten')).toBeVisible();

    await page.reload();

    await openInstrumentDemo(page);
    await expect(keptPictures).toHaveCount(12);

    await sounds.getByRole('button', { name: 'Katze' }).tap();
    await page.getByRole('button', { name: 'Löschen', exact: true }).tap();
    const confirm = page.getByRole('group', { name: 'Wirklich löschen?' });
    await confirm.getByRole('button', { name: 'Ja' }).tap();
    await expect(keptPictures).toHaveCount(11);
  });
});
