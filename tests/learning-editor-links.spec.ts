import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { pasteCode, shareLink } from './learning-editor-clipboard';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

async function code(source: Locator) {
  return (await source.locator('.cm-line').allTextContents()).join('\n');
}

const sharedLinks: { name: string; url: string }[] = JSON.parse(readFileSync(new URL('./fixtures/real-links.json', import.meta.url), 'utf8'));

test('confirms the shared drum and bass link, plays both lines, and writes back its live slider', async ({ page }, testInfo) => {
  await observeOutput(page, 'audible');
  const editor = await gotoLearningEditor(page);
  await editor.getByRole('button', { name: 'Playground', exact: true }).click();
  const source = editor.getByRole('textbox');
  const { url } = sharedLinks.find(link => link.name === 'Shared drum and bass pattern')!;
  const shared = Buffer.from(decodeURIComponent(new URL(url).hash.slice(1)), 'base64').toString('utf8');
  expect(shared).toContain('slider(1.104,0,8)');

  const draft = '// Keep this draft until I confirm.';
  await source.press('Control+a');
  await page.keyboard.insertText(draft);
  const prompts: string[] = [];
  page.once('dialog', async dialog => { prompts.push(dialog.type()); await dialog.dismiss(); });
  await pasteCode(source, url);
  expect(prompts).toEqual(['confirm']);
  await expect.poll(() => code(source)).toBe(draft);
  page.once('dialog', async dialog => { prompts.push(dialog.type()); await dialog.accept(); });
  await pasteCode(source, url);
  expect(prompts).toEqual(['confirm', 'confirm']);
  await expect.poll(() => code(source)).toBe(shared);

  const slider = editor.getByRole('slider', { name: 'Slider (lpenv)', exact: true });
  await expect(slider).toHaveAttribute('aria-valuetext', '1.104');
  const cycleSeconds = 4 * 60 / 140;
  const measureCycle = async (cycle: number) => {
    await expect.poll(() => page.evaluate(() => window.outputPcmDuration!()), { timeout: 8000 })
      .toBeGreaterThan((cycle + 1) * cycleSeconds);
    return page.evaluate(({ cycle, seconds }) => {
      const pcm = window.outputPcm!(cycle * seconds, seconds)!;
      function rms(start: number, end: number, difference = false) {
        const from = Math.max(1, Math.round(start * pcm.length / 4));
        const to = Math.round(end * pcm.length / 4);
        let energy = 0;
        for (let frame = from; frame < to; frame++) {
          const sample = difference ? pcm[frame] - pcm[frame - 1] : pcm[frame];
          energy += sample * sample;
        }
        return Math.sqrt(energy / (to - from));
      }
      const beats = [0, 1, 2, 3];
      return {
        kickBursts: beats.map(beat => rms(beat, beat + 0.07)),
        betweenKicks: beats.map(beat => rms(beat + 0.56, beat + 0.94)),
        bassBrightness: Math.max(...beats.map(beat => rms(beat + 0.56, beat + 0.94, true))),
      };
    }, { cycle, seconds: cycleSeconds });
  };

  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  const before = await measureCycle(0);
  await slider.press('End');
  await expect(slider).toHaveValue('8');
  await expect.poll(() => code(source)).toBe(shared.replace('slider(1.104,0,8)', 'slider(8,0,8)'));
  const sliderTime = await page.evaluate(() => window.outputPcmDuration!());
  const after = await measureCycle(Math.ceil(sliderTime / cycleSeconds) + 1);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
  await testInfo.attach('Shared link PCM measurements', { body: JSON.stringify({ before, after }), contentType: 'application/json' });
  // Four strong transients at quarter-note boundaries and sustained bass between them.
  expect(Math.min(...before.kickBursts)).toBeGreaterThan(0.1);
  expect(Math.max(...before.betweenKicks)).toBeGreaterThan(0.025);
  // The slider opens the sawtooth's filter envelope. Compare matching inter-kick windows.
  expect(after.bassBrightness).toBeGreaterThan(before.bassBrightness * 1.15);
});

test('asks before replacing a draft and plays a link with the default prebake script', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const draft = '$: note("c4").s("marimba")';
  await source.press('Control+a');
  await page.keyboard.insertText(draft);
  const shared = `// Prebake script
const ratchet = register('ratchet', (pat) => pat.sometimes(ply(2)))

$: note("a4").s("sine").ratchet()`;
  const link = shareLink(shared, 'cold.strudel.cc');
  const prompts: string[] = [];
  page.once('dialog', dialog => {
    prompts.push(dialog.type());
    void dialog.dismiss();
  });
  await pasteCode(source, link);
  expect(prompts).toEqual(['confirm']);
  await expect.poll(() => code(source)).toBe(draft);
  page.once('dialog', dialog => { void dialog.accept(); });
  await pasteCode(source, link);
  await expect.poll(() => code(source)).toBe(shared);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);
});

test('a short link displays a hint and leaves the code intact', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const before = await code(source);
  await pasteCode(source, 'https://strudel.cc/?id=1234');
  await expect(editor.getByRole('status').filter({
    hasText: /copy the code from strudel\.cc|kopiere den code von strudel\.cc/i,
  })).toBeVisible();
  expect(await code(source)).toBe(before);
});
