import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

async function openCode(page: Page) {
  const editor = await gotoLearningEditor(page);
  return { editor, source: editor.getByRole('textbox'), german: (await editor.getAttribute('lang')) === 'de' };
}

async function writeCode(page: Page, source: Locator, code: string) {
  await source.press('Control+a');
  await page.keyboard.insertText(code);
}

test('marks a missing quote while the last good revision keeps playing', async ({ page }) => {
  await observeOutput(page);
  const { editor, source, german } = await openCode(page);
  const melody = '$: note("<[a4 a4 a4 a4] [b4 b4 b4 b4]>").s("marimba")._staff()';
  await writeCode(page, source, `setcpm(112/4)\n\n${melody}`);
  await expect(editor.getByRole('group', { name: /^(Measure|Takt) 1: A4 / })).toBeVisible();
  await editor.getByRole('button', { name: german ? 'Abspielen' : 'Play', exact: true }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);

  await writeCode(page, source, `setcpm(112/4)\n\n${melody.replace('marimba"', 'marimba')}`);
  const message = german ? /Zeile 3.*Anführungszeichen/i : /Line 3.*quote/i;
  await expect(editor.getByRole('status').filter({ hasText: message })).toBeVisible();
  await expect(source.locator('.learning-code-error')).toContainText('marimba');
  if ((page.viewportSize()?.width ?? 0) <= 680) {
    await expect(editor.getByRole('toolbar', { name: /symbols|symbole/i })).toContainText(message);
  }
  await expect.poll(() => outputPitch(page)).toBeCloseTo(494, -1);
  await expect(editor.getByRole('button', { name: /^(Stop|Stopp)$/ })).toBeVisible();
  await writeCode(page, source, `setcpm(112/4)\n\n${melody}`);
  await expect(source.locator('.learning-code-error')).toHaveCount(0);
  await expect(editor.getByText(message)).toHaveCount(0);
});

const brokenCode = [
  { code: '$: note("c4).s("marimba")', en: /Line 2.*quote/i, de: /Zeile 2.*Anführungszeichen/i },
  { code: '$: note(c4").s("marimba")', en: /Line 2.*quote/i, de: /Zeile 2.*Anführungszeichen/i },
  { code: '$: note("c4"\n$: s("bd")', en: /Line 2.*missing.*\)/i, de: /Zeile 2.*\).*fehlt/i },
  { code: '$: note("c4"))', en: /Line 2.*extra.*\)/i, de: /Zeile 2.*\).*zu viel/i },
  { code: '$: note("c4") s("marimba")', en: /Line 2.*dot/i, de: /Zeile 2.*Punkt/i },
  { code: '$: note("[c4 e4")', en: /Line 2.*missing.*\]/i, de: /Zeile 2.*\].*fehlt/i },
  { code: '$: note("c4 e4]")', en: /Line 2.*extra.*\]/i, de: /Zeile 2.*\].*zu viel/i },
  { code: '$: note("<c4 e4")', en: /Line 2.*missing.*>/i, de: /Zeile 2.*>.*fehlt/i },
  { code: '$: note("c4 e4>")', en: /Line 2.*extra.*>/i, de: /Zeile 2.*>.*zu viel/i },
  { code: '$: note("c4 & e4")', en: /Line 2.*character.*&/i, de: /Zeile 2.*Zeichen.*&/i },
  { code: '$: note("c4").rooom(0.5)', en: /Line 2.*Did you mean room\?/i, de: /Zeile 2.*Meintest du room\?/i },
  { code: '$: ntoe', en: /Line 2.*Did you mean note\?/i, de: /Zeile 2.*Meintest du note\?/i },
  { code: '$: note("fish")', en: /Line 2.*fish.*not a note/i, de: /Zeile 2.*fish.*keine Note/i },
  { code: '$: note("h4")', en: /Line 2.*Did you mean b4\? In Strudel, H is b\./i, de: /Zeile 2.*Meintest du b4\? In Strudel heißt H b\./i },
];

test('explains common code mistakes in the page language and preserves the typed source', async ({ page }) => {
  const { editor, source, german } = await openCode(page);
  for (const { code, de, en } of brokenCode) {
    await test.step(code, async () => {
      await writeCode(page, source, `setcpm(112/4)\n${code}`);
      await expect(editor.getByRole('status').filter({ hasText: german ? de : en })).toBeVisible({ timeout: 1500 });
      await expect(source.locator('.learning-code-error')).toHaveText(code.split('\n')[0]);
      const unknown = code.includes('rooom') ? 'rooom' : code.includes('ntoe') ? 'ntoe' : undefined;
      if (unknown) await expect(source.locator('.learning-code-diagnostic-word')).toHaveText(unknown);
      await expect(source).toContainText(code.split('\n').at(-1)!);
    });
  }
});

test('shows a Strudel-only MIDI message while another line plays', async ({ page }) => {
  await observeOutput(page);
  const { editor, source, german } = await openCode(page);
  await writeCode(page, source, 'setcpm(240)\n$: note("c4").midi()\n$: note("a4").s("sine")');
  await expect(editor.getByRole('status').filter({
    hasText: german ? /nur auf strudel\.cc/ : /works on strudel\.cc only/,
  })).toBeVisible();
  await expect(source.locator('.learning-code-diagnostic-word')).toHaveText('midi');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);
});

test('shows the raw message when the editor cannot explain an error', async ({ page }) => {
  const { editor, source, german } = await openCode(page);
  await writeCode(page, source, 'setcpm(0)');
  const generic = german ? 'Dieser Code konnte nicht abgespielt werden.' : 'This code could not play.';
  const status = editor.getByRole('status').filter({ hasText: generic });
  await expect(status).toContainText('Tempo must be a finite positive number.');
});

test('suggests marimba and silences that line while the other line plays', async ({ page }) => {
  await observeOutput(page);
  const { editor, source, german } = await openCode(page);
  const unknownSound = '$: note("a4 a4").s("marimbaa marimba")';
  await writeCode(page, source, `setcpm(112/4)\n${unknownSound}\n$: note("e5").s("sine")`);
  const warning = german ? /Zeile 2.*stumm.*Meintest du marimba\?/i : /Line 2.*silent.*Did you mean marimba\?/i;
  await expect(editor.getByRole('status').filter({ hasText: warning })).toBeVisible();
  await expect(source.locator('.learning-code-warning')).toHaveText(unknownSound);
  await expect(source.locator('.learning-code-error')).toHaveCount(0);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();

  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(659.25))).toBeGreaterThan(-52);
  const heardMutedLine = await page.evaluate(async () => {
    const cycle = 4 * 60 / 112 * 1000;
    const end = performance.now() + cycle;
    while (performance.now() < end) {
      if (window.outputLevelNear!(440) > -60) return true;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    return false;
  });
  expect(heardMutedLine).toBe(false);
});

test('warns before a late sound in a Mini Notation alternation can play', async ({ page }) => {
  await observeOutput(page);
  const { editor, source, german } = await openCode(page);
  const lateSound = '$: s("<marimba [marimba ~] marimbaa>").note("a4").room(0.1)';
  await writeCode(page, source, `setcpm(112/4)\n${lateSound}\n$: note("e5").s("sine")`);
  const warning = german ? /Zeile 2.*stumm.*Meintest du marimba\?/i : /Line 2.*silent.*Did you mean marimba\?/i;
  await expect(editor.getByRole('status').filter({ hasText: warning })).toBeVisible();
  await expect(source.locator('.learning-code-warning')).toHaveText(lateSound);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(659.25))).toBeGreaterThan(-52);
  expect(await page.evaluate(() => window.outputLevelNear!(440))).toBeLessThan(-60);

  await writeCode(page, source, `setcpm(112/4)\n${lateSound}.s("marimba")`);
  await expect(source.locator('.learning-code-warning')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(440))).toBeGreaterThan(-52);
});

test('keeps the previous revision when a late note in an alternation is invalid', async ({ page }) => {
  await observeOutput(page);
  const { editor, source, german } = await openCode(page);
  await writeCode(page, source, 'setcpm(112/4)\n$: note("<a4 b4>").s("sine")._staff()');
  await expect(editor.getByRole('group', { name: /^(Measure|Takt) 1: A4 / })).toBeVisible();
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(440))).toBeGreaterThan(-52);

  const lateNote = '$: s("marimba").note("<c4 [c4 ~] h4>")';
  await writeCode(page, source, `setcpm(112/4)\n${lateNote}`);
  const message = german ? /Zeile 2.*Meintest du b4\?/i : /Line 2.*Did you mean b4\?/i;
  await expect(editor.getByRole('status').filter({ hasText: message })).toBeVisible();
  await expect(source.locator('.learning-code-error')).toHaveText(lateNote);
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(493.88))).toBeGreaterThan(-52);
});

const denseShapes = [
  'note("c4*48").layer(x => x.fast(16), x => x.fast(16))',
  'note("c4*48").layer(fast(16), fast(16))',
  'note("c4").layer(x => "[c4*48]*16", x => "[c4*48]*16").note()',
  'note("c4*24").layer(x => x.fast("<32 16>"), x => x.fast("<32 16>"))',
  'note("c4").inside(64, x => note("c4*32"))',
  'note("c4*24").fast(32).superimpose(x => x)',
  'note("c4*24").fast(32).off(1/8, x => x)',
];

for (const shape of denseShapes) {
  test(`warns about a dense pattern and plays it (${shape})`, async ({ page }) => {
    await observeOutput(page);
    const { editor, source, german } = await openCode(page);
    const line = `$: ${shape}.s("sine").gain(0.35)`;
    await writeCode(page, source, `setcps(0.25)\n${line}`);
    const warning = german ? /für ein handy zu aufwendig/i : /heavy for a phone/i;
    await expect(editor.getByRole('status').filter({ hasText: warning })).toBeVisible();
    await expect(source.locator('.learning-code-warning')).toHaveText(line);
    await expect(source.locator('.learning-code-error')).toHaveCount(0);

    await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
    await expect.poll(() => page.evaluate(() => window.outputLevel!()), { intervals: [20, 40, 100] }).toBeGreaterThan(0.005);
  });
}
