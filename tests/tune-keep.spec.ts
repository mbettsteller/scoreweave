import { expect, test, type Page } from '@playwright/test';
import { expectPianoPitch, observeOutput } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function openTune(page: Page) {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  return page.getByRole('region', { name: 'Write a tune' });
}

test('a kept staff picture opens and plays the Tune after reload', async ({ page }) => {
  await observeOutput(page);
  const tune = await openTune(page);
  const note = tune.getByRole('button', { name: /^Measure 1, beat 1,/ });
  await note.press('Space');
  await note.press('ArrowUp');
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  const keep = tune.getByRole('button', { name: 'Keep', exact: true });
  const pictures = tune.getByRole('group', { name: 'Kept tunes' });
  const picture = pictures.getByRole('button', { name: 'Measure 1: D4, rest, C4, C4. Measure 2: C4, C4, C4, C4.' });
  await keep.press('Enter', { timeout: 2000 });
  await expect(picture).toBeVisible();
  await expect(picture.locator('svg')).toBeVisible();
  expect((await picture.boundingBox())!.width).toBeLessThan(220);

  await page.reload();

  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(note).toHaveAccessibleName('Measure 1, beat 1, C4');
  await expect(picture).toHaveAttribute('aria-pressed', 'false');

  await note.press('Space');
  await note.press('ArrowUp');
  await tune.getByRole('button', { name: 'Before', exact: true }).press('Enter');
  await picture.press('Enter');
  await expect(picture).toHaveAttribute('aria-pressed', 'true');
  await expect(note).toHaveAccessibleName('Measure 1, beat 1, D4');
  await expect(note).toHaveAttribute('aria-pressed', 'false');
  await expect(tune.getByRole('switch', { name: 'Measure 1, beat 2, rest' })).not.toBeChecked();
  await expect(tune.getByRole('button', { name: 'Before', exact: true })).toBeHidden();
  await expectPianoPitch(page, 293.66);
});

test('edits to a kept Tune update its staff picture and save a rest’s last pitch', async ({ page }) => {
  const tune = await openTune(page);
  const keep = tune.getByRole('button', { name: 'Keep', exact: true });
  const picture = tune.getByRole('group', { name: 'Kept tunes' }).getByRole('button');
  const note = tune.getByRole('button', { name: /^Measure 1, beat 1,/ });
  const toggle = tune.getByRole('switch', { name: /^Measure 1, beat 1,/ });

  await keep.press('Enter');
  await expect(picture).toBeVisible();
  await picture.press('Enter');
  await note.press('Space');
  await note.press('ArrowUp');
  await note.press('ArrowUp');
  await expect(picture).toHaveAccessibleName('Measure 1: E4, C4, C4, C4. Measure 2: C4, C4, C4, C4.');
  await toggle.press('Space');
  await expect(picture).toHaveAccessibleName('Measure 1: rest, C4, C4, C4. Measure 2: C4, C4, C4, C4.');

  await page.reload();

  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(picture).toHaveAccessibleName('Measure 1: rest, C4, C4, C4. Measure 2: C4, C4, C4, C4.');
  await picture.press('Enter');
  await toggle.press('Space');
  await expect(note).toHaveAccessibleName('Measure 1, beat 1, E4');
  await expect(picture).toHaveAccessibleName('Measure 1: E4, C4, C4, C4. Measure 2: C4, C4, C4, C4.');
});

test('deleting a kept Tune asks in place and keeps the current Tune playable', async ({ page }) => {
  await observeOutput(page);
  const tune = await openTune(page);
  const keep = tune.getByRole('button', { name: 'Keep', exact: true });
  const pictures = tune.getByRole('group', { name: 'Kept tunes' });
  const picture = pictures.getByRole('button');
  const remove = tune.getByRole('button', { name: 'Delete', exact: true });
  const confirmation = tune.getByRole('group', { name: 'Really delete?' });
  const reject = confirmation.getByRole('button', { name: 'No', exact: true });

  await keep.press('Enter');
  await expect(picture).toBeFocused();
  await remove.press('Enter', { timeout: 2000 });
  await expect(reject).toBeFocused();
  await reject.press('Enter');
  await expect(confirmation).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(picture).toBeVisible();

  await remove.press('Enter');
  await confirmation.getByRole('button', { name: 'Yes', exact: true }).press('Enter');
  await expect(pictures).toBeHidden();
  await expect(keep).toBeFocused();
  await expectPianoPitch(page, 261.63);

  await page.reload();

  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(pictures).toBeHidden();
});

test('keeping the same Tune from two tabs highlights one shared staff picture', async ({ page, context }) => {
  const tune = await openTune(page);
  const other = await context.newPage();
  const otherTune = await openTune(other);
  const keep = (view: typeof tune) => view.getByRole('button', { name: 'Keep', exact: true });
  const pictures = (view: typeof tune) => view.getByRole('group', { name: 'Kept tunes' }).getByRole('button');

  await Promise.all([keep(tune).press('Enter'), keep(otherTune).press('Enter')]);
  await expect(pictures(tune)).toHaveCount(1);
  await expect(pictures(otherTune)).toHaveCount(1);
  await expect(pictures(tune)).toHaveAttribute('aria-pressed', 'true');
  await expect(pictures(otherTune)).toHaveAttribute('aria-pressed', 'true');

  await page.reload();

  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(pictures(tune)).toHaveCount(1);
  await expect(pictures(tune)).toHaveAttribute('aria-pressed', 'false');
});

test('an aborted keep leaves the Tune playable and can be retried', async ({ page }) => {
  await observeOutput(page);
  await page.addInitScript(() => {
    const add = IDBObjectStore.prototype.add;
    let fail = true;
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args);
      if (fail && this.name === 'tunes') {
        fail = false;
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
      }
      return request;
    };
  });
  const tune = await openTune(page);
  const keep = tune.getByRole('button', { name: 'Keep', exact: true });
  const pictures = tune.getByRole('group', { name: 'Kept tunes' });
  const failure = tune.getByRole('status').filter({ hasText: "Couldn't keep it on this device" });

  await keep.press('Enter');
  await expect(failure).toBeVisible();
  await expect(pictures).toBeHidden();
  await expectPianoPitch(page, 261.63);
  await keep.press('Enter');
  await expect(failure).toBeHidden();
  await expect(pictures.getByRole('button')).toHaveCount(1);
});

test.describe('German Tune keeping by touch', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('keeps at most twelve distinct Tunes across tabs', async ({ page, context }) => {
    const open = 'Schreibe eine Melodie';
    const view = (tab: Page) => tab.getByRole('region', { name: open });
    const start = (tab: Page) => tab.getByRole('button', { name: open }).tap();
    const keep = (tab: Page) => view(tab).getByRole('button', { name: 'Behalten', exact: true });
    const back = view(page).getByRole('button', { name: 'Zurück zur Instrumenten-Demo' });
    const pictures = (tab: Page) => view(tab).getByRole('group', { name: 'Gespeicherte Melodien' }).getByRole('button');
    const full = (tab: Page) => view(tab).getByRole('status').filter({ hasText: 'Lösche eine Melodie, um eine neue zu behalten' });

    async function changeRhythm(tab: Page, mask: number) {
      for (let beat = 1; beat <= 4; beat++) {
        if (mask & (1 << (beat - 1))) {
          await view(tab).getByRole('switch', { name: `Takt 1, Schlag ${beat}, C4` }).tap();
        }
      }
    }

    await gotoInstrumentDemo(page);
    for (let count = 0; count < 11; count++) {
      await start(page);
      await changeRhythm(page, count);
      await keep(page).tap();
      await expect(pictures(page)).toHaveCount(count + 1);
      if (count === 1) {
        await expect(pictures(page).last()).toHaveAccessibleName('Takt 1: Pause, C4, C4, C4. Takt 2: C4, C4, C4, C4.');
      }
      await back.tap();
    }

    const other = await context.newPage();
    await other.goto('/');
    await Promise.all([start(page), start(other)]);
    await Promise.all([changeRhythm(page, 11), changeRhythm(other, 12)]);
    await Promise.all([keep(page).tap(), keep(other).tap()]);
    await expect.poll(async () => Number(await full(page).isVisible()) + Number(await full(other).isVisible())).toBe(1);

    await page.reload();

    await openInstrumentDemo(page);
    await start(page);
    await expect(pictures(page)).toHaveCount(12);
    await keep(page).tap();
    await expect(pictures(page).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(full(page)).toBeHidden();
  });
});
