import { expect, test } from '@playwright/test';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('opens the reading detour on the third measure and stops the demonstration', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const read = demo.getByRole('button', { name: 'Read three notes' });

  await expect(read).toBeVisible();
  await demo.getByRole('button', { name: 'Play', exact: true }).press('Space');
  await expect(demo.locator('#demo-staff [data-active]')).toBeVisible();
  await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);
  await read.press('Enter');

  const detour = page.getByRole('region', { name: 'Read three notes' });
  await expect(detour.getByRole('heading')).toBeFocused();
  const staff = detour.getByRole('img', { name: 'Four-measure melody in 4/4' });
  await expect(staff.locator('.vf-stave')).toHaveCount(4);
  await expect(staff.locator('.vf-stavenote')).toHaveCount(20);
  await expect(staff.locator('[data-asked]')).toHaveAttribute('data-note', '13');
  await expect(staff.locator('[data-active]')).toHaveCount(0);
  await expectSilentOutput(page);
});

test('returns to Backstage from the demo after leaving the Reading Detour', async ({ page }) => {
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const backstage = page.getByRole('button', { name: 'Back to Backstage', exact: true });
  await expect(backstage).toBeVisible();
  await demo.getByRole('button', { name: 'Read three notes' }).press('Enter');

  const detour = page.getByRole('region', { name: 'Read three notes' });
  await expect(detour.getByRole('heading')).toBeFocused();
  await expect(backstage).toBeHidden();
  await detour.getByRole('button', { name: 'Back', exact: true }).press('Enter');

  await expect(demo.getByRole('heading')).toBeFocused();
  await backstage.press('Enter');
  await page.getByRole('button', { name: 'Instrument demo', exact: true }).press('Enter');
  await expect(demo.getByRole('heading')).toBeFocused();
  await expect(demo.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('names the three marked notes by keyboard and returns to the start of the selected instrument', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('radio', { name: 'Marimba' }).press('Space');
  await demo.getByRole('button', { name: 'Read three notes' }).press('Enter');

  const detour = page.getByRole('region', { name: 'Read three notes' });
  const staff = detour.getByRole('img', { name: 'Four-measure melody in 4/4' });
  const mark = staff.locator('[data-asked]');
  const answers = detour.getByRole('group', { name: 'Your answer' });
  await expect(answers.getByRole('button')).toHaveText(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  for (const { letter, note } of [{ letter: 'G', note: '13' }, { letter: 'A', note: '14' }, { letter: 'F', note: '16' }]) {
    await expect(mark).toHaveAttribute('data-note', note);
    await answers.getByRole('button', { name: letter, exact: true }).press('Space');
    await expect(detour.getByText(letter, { exact: true }).and(detour.getByRole('status'))).toBeVisible();
    await expect(mark).toHaveAttribute('data-note', note);
  }

  await expect(detour.getByText('You read all three notes.')).toBeVisible();
  await expect(answers).toBeHidden();
  await expect(mark).toHaveCount(0);
  const back = detour.getByRole('button', { name: 'Back to the music', exact: true });
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(demo.getByRole('heading')).toBeFocused();
  await expect(demo.getByRole('radio', { name: 'Marimba' })).toBeChecked();
  await expect(demo.locator('#demo-staff [data-asked]')).toHaveCount(0);
  await expect(demo.locator('#demo-staff [data-active]')).toHaveAttribute('data-note', '1');
  await expect(demo.getByRole('img', { name: 'Marimba' })).toHaveAttribute('data-sounding', 'C4');
  await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);
});

test.describe('German touch navigation', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('can leave mid-answer and start the same three notes again', async ({ page }) => {
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    const read = demo.getByRole('button', { name: 'Drei Noten lesen' });
    const detour = page.getByRole('region', { name: 'Drei Noten lesen' });
    const answers = detour.getByRole('group', { name: 'Deine Antwort' });
    const mark = detour.locator('#demo-staff [data-asked]');
    const active = demo.locator('#demo-staff [data-active]');
    const pick = (letter: string) => answers.getByRole('button', { name: letter, exact: true }).tap();

    await read.tap();
    await expect(answers.getByRole('button')).toHaveText(['C', 'D', 'E', 'F', 'G', 'A', 'H']);
    await expect(mark).toBeInViewport({ ratio: 1 });
    await pick('G');
    await expect(mark).toHaveAttribute('data-note', '13');
    await detour.getByRole('button', { name: 'Zurück', exact: true }).tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await expect(demo.getByRole('img', { name: 'Klavier' })).toHaveAttribute('data-sounding', 'C4');
    await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);

    await read.tap();
    await expectSilentOutput(page);
    await expect(mark).toHaveAttribute('data-note', '13');
    await expect(detour.getByText('G', { exact: true }).and(detour.getByRole('status'))).toHaveCount(0);

    await pick('G');
    await expect(mark).toHaveAttribute('data-note', '14');
    await expect(mark).toBeInViewport({ ratio: 1 });
    await pick('A');
    await expect(mark).toHaveAttribute('data-note', '16');
    await expect(mark).toBeInViewport({ ratio: 1 });
    await pick('F');
    await expect(detour.getByText('Du hast alle drei Noten gelesen.')).toBeVisible();
    await detour.getByRole('button', { name: 'Zurück zur Musik', exact: true }).tap();
    await expect(active).toHaveAttribute('data-note', '1');

    await demo.getByRole('button', { name: 'Rhythmuslektion öffnen' }).tap();
    await page.getByRole('button', { name: 'Zurück zur Instrumenten-Demo' }).tap();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page);
  });
});
