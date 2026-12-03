import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openLearningEditor } from './navigation';

async function keepRecordedVoice(page: Page) {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'My voice', exact: true }).click();
  await page.getByRole('button', { name: 'Use it', exact: true }).click();
  await page.getByRole('button', { name: 'Keep my voice on this device' }).press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' }))
    .toHaveAttribute('aria-pressed', 'true');
}

async function writeCode(page: Page, code: string) {
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText(code);
  return editor;
}

test('plays the saved Voice Sound as my_voice, pitched against C4', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await keepRecordedVoice(page);
  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();

  await writeCode(page, 'setcpm(120)\n$: note("g4").s("my_voice")');
  await expect(editor.getByText(/no voice|noch keine Stimme/i)).toHaveCount(0);
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Math.abs(await outputPitch(page) - 392), { intervals: [20, 40], timeout: 4000 })
    .toBeLessThan(10);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
  await expectSilentOutput(page, 100);

  await writeCode(page, 'setcpm(120)\n$: s("my_voice")');
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Math.abs(await outputPitch(page) - 262), { intervals: [20, 40], timeout: 4000 })
    .toBeLessThan(8);
});

test('says plainly that no voice is saved and keeps that line silent', async ({ page }) => {
  await observeOutput(page);
  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();
  await writeCode(page, 'setcpm(120)\n$: note("g4").s("my_voice")\n$: note("e5").s("sine")');
  await expect(editor.getByRole('status').filter({ hasText: /Line 2.*no voice is saved|Zeile 2.*keine Stimme/i }))
    .toBeVisible();
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Math.abs(await outputPitch(page) - 659), { intervals: [20, 40], timeout: 4000 })
    .toBeLessThan(15);
});

test.describe('a voice handed over from the start page', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('is kept from the Instrument demo and then plays as my_voice in the code editor', async ({ page }) => {
    await installVoiceMicrophone(page);
    await observeOutput(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Record my voice' }).tap();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Instrument demo', exact: true }).tap();

    const demo = page.getByRole('region', { name: 'Instrument demo' });
    const keep = demo.getByRole('button', { name: 'Keep my voice on this device' });
    await expect(keep).toBeInViewport({ ratio: 1 });
    const covered = await keep.evaluate(node => {
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !(top === node || node.contains(top));
    });
    expect(covered).toBe(false);
    await keep.tap();
    await demo.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).tap();
    await expect(demo.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect(keep).toBeHidden();

    await page.goto('/');
    const editor = await openLearningEditor(page);
    await editor.getByRole('textbox').click();
    await writeCode(page, 'setcpm(120)\n$: s("my_voice")');
    await expect(editor.getByText(/no voice|noch keine Stimme/i)).toHaveCount(0);
    await editor.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(async () => Math.abs(await outputPitch(page) - 262), { intervals: [20, 40], timeout: 4000 })
      .toBeLessThan(8);
  });
});
