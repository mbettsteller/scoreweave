import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo, openLearningEditor } from './navigation';

async function keepRecordedVoice(page: Page, picture: string) {
  await page.getByRole('button', { name: 'My voice', exact: true }).click();
  await page.getByRole('button', { name: 'Use it', exact: true }).click();
  await page.getByRole('button', { name: 'Keep my voice on this device' }).press('Space');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: picture }).press('Enter');
  await expect(page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: picture }))
    .toHaveAttribute('aria-pressed', 'true');
}

async function writeCode(page: Page, code: string) {
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(code);
  return editor;
}

async function expectPitch(page: Page, hertz: number, tolerance: number) {
  await expect.poll(async () => Math.abs(await outputPitch(page) - hertz), { intervals: [20, 40], timeout: 4000 })
    .toBeLessThan(tolerance);
}

test('every kept voice plays by the name of its picture, and my_voice is the selected one', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await keepRecordedVoice(page, 'Cat');
  await page.reload();
  await openInstrumentDemo(page);
  await keepRecordedVoice(page, 'Dog');
  const kept = page.getByRole('group', { name: 'Kept voices' });
  await expect(kept.getByRole('button')).toHaveCount(2);
  await expect(page.getByText('voice_dog', { exact: false })).toBeVisible();
  await kept.getByRole('button', { name: 'Cat' }).click();
  await expect(page.getByText('voice_cat', { exact: false })).toBeVisible();

  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();
  const play = editor.getByRole('button', { name: 'Play', exact: true });
  const stop = editor.getByRole('button', { name: 'Stop', exact: true });

  await writeCode(page, 'setcpm(120)\n$: note("g4").s("voice_cat")');
  await expect(editor.getByRole('status').filter({ hasText: /Line 2/ })).toHaveCount(0);
  await play.click();
  await expectPitch(page, 392, 10);
  await stop.click();
  await expectSilentOutput(page, 100);

  await writeCode(page, 'setcpm(120)\n$: note("e4").s("voice_dog")');
  await expect(editor.getByRole('status').filter({ hasText: /Line 2/ })).toHaveCount(0);
  await play.click();
  await expectPitch(page, 330, 8);
  await stop.click();

  await writeCode(page, 'setcpm(120)\n$: s("my_voice")');
  await play.click();
  await expectPitch(page, 262, 8);
});

test('a voice name that is not kept, or not a voice name, says so plainly and stays silent', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await keepRecordedVoice(page, 'Cat');
  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();

  await writeCode(page, 'setcpm(120)\n$: note("g4").s("voice_fox")\n$: note("e5").s("sine")');
  await expect(editor.getByRole('status').filter({ hasText: /Line 2.*voice_fox.*not kept|Zeile 2.*voice_fox.*nicht behalten/i }))
    .toBeVisible();
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expectPitch(page, 659, 15);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();

  await writeCode(page, 'setcpm(120)\n$: note("g4").s("voice_xyz")');
  await expect(editor.getByRole('status').filter({ hasText: /Line 2.*voice_xyz|Zeile 2.*voice_xyz/i })).toBeVisible();
});
