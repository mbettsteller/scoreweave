import { expect, test } from '@playwright/test';
import { drumOutputSteps, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

test('keeps and plays a handwritten Drum Loop after the learner chooses a picture', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const open = page.getByRole('button', { name: 'Build a beat' });
  await open.press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const code = drums.locator('code');
  const skip = drums.getByRole('button', { name: 'Skip' });
  await drums.getByRole('button', { name: 'Stop', exact: true }).press('Enter');

  const choosingFile = page.waitForEvent('filechooser', { timeout: 2000 });
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Space', { timeout: 2000 });
  const file = await choosingFile;
  await file.setFiles({
    name: 'my-friends-beat.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('\uFEFF// A beat from a friend\r\n\r\n $: s("~ sd*2")\r\n  // Mute the hi-hat\r\n_$: s("hh*8")\r\n'),
  });

  const picker = drums.getByRole('group', { name: 'Choose a picture' });
  await expect(picker).toBeVisible();
  await expect(skip).toBeVisible();
  await expect(code).toHaveText('$: s("bd*4")');

  await picker.getByRole('button', { name: 'Dog' }).press('Enter');
  const dog = drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Dog' });
  const imported = ['$: s("~ sd*2")', '_$: s("hh*8")', '_$: s("~")', '_$: s("~")'];
  await expect(dog).toHaveAttribute('aria-pressed', 'true');
  await expect(dog).toBeFocused();
  await expect(skip).toBeHidden();
  await expect(code).toHaveText(imported);
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 3500 }).toBeGreaterThan(0);

  await page.reload();

  await openInstrumentDemo(page);
  await open.press('Enter');
  await expect(skip).toBeVisible();
  await dog.press('Space');
  await expect(code).toHaveText(imported);
  await expect(skip).toBeHidden();
});

test('a valid import takes over the picture picker even while Keep reads storage', async ({ page }) => {
  await page.addInitScript(() => {
    const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
    let release: (() => void) | undefined;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      ...complete,
      set(this: IDBTransaction, callback: (event: Event) => void) {
        if (sessionStorage.getItem('hold-keep') && this.objectStoreNames.contains('loops')) {
          sessionStorage.removeItem('hold-keep');
          complete.set!.call(this, (event: Event) => {
            release = () => callback.call(this, event);
            sessionStorage.setItem('keep-is-held', 'true');
          });
        } else {
          complete.set!.call(this, callback);
        }
      },
    });
    const arrayBuffer = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function () {
      const bytes = await arrayBuffer.call(this);
      if (this instanceof File && this.name === 'my-friends-beat.txt') {
        setTimeout(() => release?.(), 0);
      }
      return bytes;
    };
  });
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  await page.evaluate(() => sessionStorage.setItem('hold-keep', 'true'));
  await drums.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('keep-is-held'))).toBe('true');

  const choosingFile = page.waitForEvent('filechooser');
  const importButton = drums.getByRole('button', { name: 'Import', exact: true });
  await importButton.press('Enter');
  await (await choosingFile).setFiles({
    name: 'my-friends-beat.txt', mimeType: 'text/plain', buffer: Buffer.from('$: s("cp*4")'),
  });
  await expect(importButton).toHaveAttribute('aria-expanded', 'true');
  const picker = drums.getByRole('group', { name: 'Choose a picture' });
  await picker.getByRole('button', { name: 'Dog' }).press('Enter');
  await expect(drums.locator('code').first()).toHaveText('$: s("cp*4")');
  await expect(drums.getByRole('button', { name: 'Dog' })).toHaveAttribute('aria-pressed', 'true');
});

test('imports an exported Drum Loop under a new picture', async ({ page }, testInfo) => {
  await gotoInstrumentDemo(page);
  const open = page.getByRole('button', { name: 'Build a beat' });
  await open.press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const code = drums.locator('code');
  const picker = drums.getByRole('group', { name: 'Choose a picture' });
  const kept = drums.getByRole('group', { name: 'Kept beats' });
  await drums.getByRole('button', { name: 'Skip' }).press('Enter');
  await drums.getByRole('button', { name: 'Line 2 enabled' }).press('Space');
  const exported = ['$: s("bd*4")', '_$: s("~ sd")', '$: s("hh*8")', '$: s("~ ~ ~ cp")'];
  await expect(code).toHaveText(exported);
  await drums.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await picker.getByRole('button', { name: 'Cat' }).press('Enter');
  const cat = kept.getByRole('button', { name: 'Cat' });
  await expect(cat).toHaveAttribute('aria-pressed', 'true');

  const downloading = page.waitForEvent('download');
  await drums.getByRole('button', { name: 'Export code' }).press('Enter');
  const download = await downloading;
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  await drums.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await open.press('Enter');
  await expect(code).toHaveText('$: s("bd*4")');

  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles(file);
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Cat' })).toBeHidden();
  await picker.getByRole('button', { name: 'Dog' }).press('Space');
  await expect(kept.getByRole('button', { name: 'Dog' })).toHaveAttribute('aria-pressed', 'true');
  await expect(cat).toHaveAttribute('aria-pressed', 'false');
  await expect(code).toHaveText(exported);
});

const invalidFiles = [
  { name: 'unknown sound', buffer: Buffer.from('$: s("bass")') },
  { name: 'five lines', buffer: Buffer.from('$: s("bd")\n'.repeat(5)) },
  { name: 'more than sixteen steps', buffer: Buffer.from('$: s("bd*8 sd ~ cp")') },
  { name: 'non-finite repetition count', buffer: Buffer.from('$: s("bd*Infinity")') },
  { name: 'arbitrary JavaScript', buffer: Buffer.from('$: s("cp")\ndocument.title = "Executed"') },
  { name: 'a binary control character', buffer: Buffer.from('// \0\n$: s("cp")') },
  {
    name: 'binary bytes that are not UTF-8',
    buffer: Buffer.concat([Buffer.from('// '), Buffer.from([0x80, 0xff]), Buffer.from('\n$: s("cp")')]),
  },
];

for (const { name, buffer } of invalidFiles) {
  test(`rejects ${name} while the current Drum Loop plays`, async ({ page }) => {
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
    const drums = page.getByRole('region', { name: 'Build a beat' });
    await drumOutputSteps(page, 0, 1);
    const choosingFile = page.waitForEvent('filechooser');
    await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
    await (await choosingFile).setFiles({ name: 'beat.txt', mimeType: 'text/plain', buffer });

    await expect(drums.getByRole('status').filter({ hasText: "Staffweave can't open this Drum Loop" })).toBeVisible();
    await expect(drums.getByRole('button', { name: 'Skip' })).toBeVisible();
    await expect(drums.locator('code')).toHaveText('$: s("bd*4")');
    await expect(drums.getByRole('group', { name: 'Choose a picture' })).toBeHidden();
    await expect(drums.getByRole('group', { name: 'Kept beats' })).toBeHidden();
    await expect(page).toHaveTitle('Build a beat · Staffweave');
    const output = await drumOutputSteps(page, 0, 17);
    expect(output.flatMap(({ rms }, step) => rms > 0.04 ? [step] : [])).toEqual([0, 4, 8, 12, 16]);
  });
}

test.describe('German touch import', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('a full collection keeps the current selection and does not load the imported file', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Baue einen Beat' }).tap();
    const drums = page.getByRole('region', { name: 'Baue einen Beat' });
    const keep = drums.getByRole('button', { name: 'Behalten', exact: true });
    const picker = drums.getByRole('group', { name: 'Wähle ein Bild' });
    const pictures = picker.getByRole('button');
    const kept = drums.getByRole('group', { name: 'Gespeicherte Beats' });
    for (let count = 0; count < 12; count++) {
      await keep.tap();
      await expect(pictures).toHaveCount(12 - count);
      await pictures.first().tap();
      await expect(kept.getByRole('button')).toHaveCount(count + 1);
    }
    const selected = kept.getByRole('button', { pressed: true });
    const selectedPicture = await selected.getAttribute('aria-label');
    const importButton = drums.getByRole('button', { name: 'Importieren', exact: true });

    const choosingInvalidFile = page.waitForEvent('filechooser');
    await importButton.tap();
    await (await choosingInvalidFile).setFiles({
      name: 'beat.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid'),
    });
    await expect(drums.getByRole('status').filter({ hasText: 'Staffweave kann diesen Beat nicht öffnen' })).toBeVisible();

    const choosingFile = page.waitForEvent('filechooser');
    await importButton.tap();
    await (await choosingFile).setFiles({
      name: 'beat.txt', mimeType: 'text/plain', buffer: Buffer.from('$: s("cp*4")'),
    });

    await expect(drums.getByRole('status').filter({ hasText: 'Lösche einen Beat, um einen neuen zu behalten' })).toBeVisible();
    await expect(picker).toBeHidden();
    await expect(kept.getByRole('button')).toHaveCount(12);
    expect(selectedPicture).toBeTruthy();
    await expect(selected).toHaveAccessibleName(selectedPicture!);
    await expect(drums.locator('code')).toHaveText('$: s("bd*4")');
  });
});
