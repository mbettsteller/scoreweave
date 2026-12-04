import { expect, test, type Page } from '@playwright/test';
import { gotoInstrumentDemo, openLearningEditor } from './navigation';

const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const tied = /completed|geschafft/i;
const skip = /^(Skip|Überspringen)$/;
const undo = /^(Undo|Rückgängig)$/;
const freeNote = /^(Free task|Freie Aufgabe):/;

async function openEditor(page: Page) {
  await page.goto('/');
  const editor = await openLearningEditor(page);
  return { editor, strip: editor.getByRole('region', { name: /^(Missions|Missionen)$/ }) };
}

test('the free task note belongs to the Mission shown, not an earlier tied one', async ({ page }) => {
  const { strip } = await openEditor(page);
  await strip.getByRole('button', { name: mission(8) }).click();
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByRole('button', { name: mission(8) })).toHaveAccessibleName(tied);
  await expect(strip.getByRole('button', { name: mission(1) })).toHaveAttribute('aria-current', 'step');
  await expect(strip.getByText(freeNote)).toBeHidden();
});

test('Undo after Skip unties the knot again', async ({ page }) => {
  const { editor, strip } = await openEditor(page);
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByRole('button', { name: mission(1) })).toHaveAccessibleName(tied);
  await editor.getByRole('button', { name: undo }).click();
  await expect(strip.getByRole('button', { name: mission(1) })).not.toHaveAccessibleName(tied);
  await expect(strip.getByRole('button', { name: mission(1) })).toHaveAttribute('aria-current', 'step');
});

for (const [width, height] of [[390, 844], [360, 640]]) {
  test(`the Start from row has a visible label at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
    const tune = page.getByRole('region', { name: 'Write a tune' });
    await tune.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
    await expect(tune.getByRole('group', { name: 'Kept tunes' }).getByRole('button')).toBeVisible();
    const { strip } = await openEditor(page);
    const group = strip.getByRole('group', { name: /^(Start from|Starten mit)$/ });
    const label = group.getByText(/^(Start from|Starten mit)$/);
    await expect(label).toBeVisible();
    const box = (await label.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
