import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function openDrumLoop(page: Page, name = 'Build a beat') {
  await page.getByRole('button', { name }).press('Enter');
  return page.getByRole('region', { name });
}

test('keeps each Drum Loop under a different picture and reloads into a fresh guide', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const drums = await openDrumLoop(page);
  const code = drums.locator('code');
  const keep = drums.getByRole('button', { name: 'Keep', exact: true });
  const picker = drums.getByRole('group', { name: 'Choose a picture' });
  const kept = drums.getByRole('group', { name: 'Kept beats' });
  const cat = kept.getByRole('button', { name: 'Cat' });
  const dog = kept.getByRole('button', { name: 'Dog' });
  const skip = drums.getByRole('button', { name: 'Skip' });

  await keep.press('Space');
  await expect(picker.getByRole('button')).toHaveCount(12);
  await picker.getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(cat).toHaveAttribute('aria-pressed', 'true');

  await skip.press('Enter');
  await keep.press('Space');
  await expect(picker.getByRole('button')).toHaveCount(11);
  await expect(picker.getByRole('button', { name: 'Cat' })).toBeHidden();
  await picker.getByRole('button', { name: 'Dog' }).press('Enter');
  await expect(kept.getByRole('button')).toHaveCount(2);
  await expect(dog).toHaveAttribute('aria-pressed', 'true');

  await page.reload();

  await openInstrumentDemo(page);
  await openDrumLoop(page);
  await expect(skip).toBeVisible();
  await expect(code).toHaveText('$: s("bd*4")');
  await expect(dog).toHaveAttribute('aria-pressed', 'false');

  await drums.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await dog.press('Space');
  await expect(skip).toBeHidden();
  await expect(code).toHaveText(['$: s("bd*4")', '$: s("~ sd")', '$: s("hh*8")', '$: s("~ ~ ~ cp")']);
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 1500 }).toBeGreaterThan(0);

  await cat.press('Enter');
  await expect(code).toHaveText(['$: s("bd*4")', '_$: s("~")', '_$: s("~")', '_$: s("~")']);
  await expect(cat).toHaveAttribute('aria-pressed', 'true');
});

test('deletes only the selected kept Drum Loop after an inline confirmation', async ({ page }) => {
  await installVoiceMicrophone(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const voices = demo.getByRole('group', { name: 'Kept voices' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).press('Space');
  await demo.getByRole('button', { name: 'Use it', exact: true }).press('Enter');
  await demo.getByRole('button', { name: 'Keep my voice on this device' }).press('Enter');
  await demo.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(voices.getByRole('button', { name: 'Cat' })).toBeVisible();

  const drums = await openDrumLoop(page);
  await drums.getByRole('button', { name: 'Skip' }).press('Enter');
  await drums.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await drums.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  const cat = drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Cat' });
  await expect(cat).toHaveAttribute('aria-pressed', 'true');

  page.on('dialog', () => { throw new Error('Delete opened a browser dialog'); });
  const remove = drums.getByRole('button', { name: 'Delete', exact: true });
  const confirmation = drums.getByRole('group', { name: 'Really delete?' });
  await remove.press('Enter');
  await confirmation.getByRole('button', { name: 'No', exact: true }).press('Enter');
  await expect(cat).toHaveAttribute('aria-pressed', 'true');
  await expect(remove).toBeFocused();

  await remove.press('Enter');
  await confirmation.getByRole('button', { name: 'Yes', exact: true }).press('Enter');
  await expect(cat).toBeHidden();
  await expect(drums.locator('code')).toHaveCount(4);
  await expect(drums.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();

  await page.reload();

  await openInstrumentDemo(page);
  await expect(voices.getByRole('button', { name: 'Cat' })).toBeVisible();
  await openDrumLoop(page);
  await expect(cat).toBeHidden();
});

test('a failed keep leaves the Drum Loop playable and lets the learner retry the same picture', async ({ page }) => {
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
  const drums = await openDrumLoop(page);
  const keep = drums.getByRole('button', { name: 'Keep', exact: true });
  const picker = drums.getByRole('group', { name: 'Choose a picture' });
  const picture = picker.getByRole('button', { name: 'Cat' });
  const kept = drums.getByRole('group', { name: 'Kept beats' });

  await keep.press('Enter');
  await picture.press('Space');
  await expect(drums.getByRole('status').filter({ hasText: "Couldn't keep it on this device" })).toBeVisible();
  await expect(keep).toBeFocused();
  await expect(kept).toBeHidden();
  await drums.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await drums.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 1500 }).toBeGreaterThan(0);

  await keep.press('Enter');
  await expect(picker.getByRole('button')).toHaveCount(12);
  await picture.press('Enter');
  await expect(kept.getByRole('button', { name: 'Cat' })).toBeVisible();
});

test.describe('German touch keeping', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('detects a full collection when another tab keeps the last picture', async ({ page, context }) => {
    const drumName = 'Baue einen Beat';
    const open = async (tab: Page) => {
      await tab.goto('/');
      await tab.getByRole('button', { name: drumName }).tap();
      return tab.getByRole('region', { name: drumName });
    };
    const drums = await open(page);
    const keep = drums.getByRole('button', { name: 'Behalten', exact: true });
    const picker = drums.getByRole('group', { name: 'Wähle ein Bild' });
    const pictures = picker.getByRole('button');
    const kept = drums.getByRole('group', { name: 'Gespeicherte Beats' });
    const full = drums.getByRole('status').filter({ hasText: 'Lösche einen Beat, um einen neuen zu behalten' });

    for (let count = 0; count < 11; count++) {
      await keep.tap();
      await expect(pictures).toHaveCount(12 - count);
      await pictures.first().tap();
      await expect(kept.getByRole('button')).toHaveCount(count + 1);
    }
    await keep.tap();
    await expect(pictures).toHaveCount(1);

    const other = await context.newPage();
    const otherDrums = await open(other);
    await otherDrums.getByRole('button', { name: 'Behalten', exact: true }).tap();
    const otherPictures = otherDrums.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button');
    await expect(otherPictures).toHaveCount(1);
    await otherPictures.first().tap();
    await expect(otherDrums.getByRole('group', { name: 'Gespeicherte Beats' }).getByRole('button')).toHaveCount(12);
    await other.close();

    await pictures.first().tap();
    await expect(full).toBeVisible();
    await expect(picker).toBeHidden();
    await expect(kept.getByRole('button')).toHaveCount(12);
    await keep.tap();
    await expect(full).toBeVisible();
    await expect(picker).toBeHidden();

    await page.reload();

    await openInstrumentDemo(page);
    await page.getByRole('button', { name: drumName }).tap();
    await expect(kept.getByRole('button')).toHaveCount(12);
    await kept.getByRole('button', { name: 'Katze' }).tap();
    await drums.getByRole('button', { name: 'Löschen', exact: true }).tap();
    await drums.getByRole('group', { name: 'Wirklich löschen?' }).getByRole('button', { name: 'Ja', exact: true }).tap();
    await expect(kept.getByRole('button')).toHaveCount(11);
    await keep.tap();
    await expect(pictures).toHaveCount(1);
    await expect(pictures.first()).toHaveAccessibleName('Katze');
  });
});
