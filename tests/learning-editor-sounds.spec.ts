import { expect, test, type Page } from '@playwright/test';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

async function openCode(page: Page) {
  await page.goto('/');
  await page.getByRole('navigation', { name: /activities|aktivitäten/i })
    .getByRole('button', { name: 'Code', exact: true }).click();
  return page.getByRole('region', { name: 'Code', exact: true });
}

function outputLevel(page: Page) {
  return page.evaluate(() => window.outputLevel!());
}

test('plays every offered sound with requests and the network blocked after loading', async ({ baseURL, context, page }) => {
  await observeOutput(page);
  const external: string[] = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(baseURL!).origin) {
      external.push(request.url());
    }
  });
  const editor = await openCode(page);
  const play = editor.getByRole('button', { name: /^(Play|Abspielen)$/ });
  await expect(play).toBeEnabled();
  await context.route('**/*', route => route.abort());
  await context.setOffline(true);

  const source = editor.getByRole('textbox');
  for (const sound of ['bd', 'bd:7', 'sd', 'sd:4', 'hh', 'hh:4', 'cp', 'cp:1', 'marimba', 'piano', 'triangle', 'sine', 'square', 'sawtooth']) {
    await test.step(sound, async () => {
      await source.press('Control+a');
      const pattern = ['bd', 'sd', 'hh', 'cp'].includes(sound.split(':')[0])
        ? `s("${sound}")` : `note("a4").s("${sound}")`;
      await page.keyboard.insertText(`setcpm(120)\n$: ${pattern}`);
      await play.click();
      await expect.poll(() => outputLevel(page), { intervals: [20, 40], timeout: 3500 }).toBeGreaterThan(0.005);
      if (sound === 'marimba') {
        await expect.poll(() => outputPitch(page), { intervals: [20, 40] }).toBeCloseTo(440, -1);
      }
      await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
      await expectSilentOutput(page, 30);
    });
  }
  expect(external).toEqual([]);
});

test('offers beginner functions and shipped sounds while keeping the editor focused', async ({ page }) => {
  const editor = await openCode(page);
  const source = editor.getByRole('textbox');
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  await source.focus();

  async function type(code: string) {
    await source.press('Control+a');
    await page.keyboard.insertText(code);
  }

  await type('$: note("c4.');
  await expect(menu).toBeHidden();
  await type('$: note("c4").');
  const first = menu.getByRole('listitem').first();
  await expect(first).toContainText('s');
  await expect(first).toContainText(/Choose what you hear|Wähle, was du hörst/);
  await expect(first.getByRole('button', { name: /^(Play|Abspielen) s$/ })).toBeVisible();
  await source.press('ArrowDown');
  await expect(first.getByRole('button').first()).toHaveAttribute('aria-current', 'true');
  await source.press('ArrowDown');
  await expect(menu.getByRole('listitem').nth(1).getByRole('button').first()).toHaveAttribute('aria-current', 'true');
  await source.press('Escape');
  await expect(menu).toBeHidden();

  await type('$: note("c4").s("');
  await expect(menu.getByRole('button', { name: 'marimba', exact: true })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'triangle', exact: true })).toBeVisible();
  const piano = menu.getByRole('button', { name: 'piano', exact: true });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await piano.tap();
  else await piano.click();
  await expect(source).toBeFocused();
  await expect(source).toContainText('note("c4").s("piano")');
  await expect(menu).toBeHidden();
});

test('plays a sound preview over the music, lowers its level and restores it afterwards', async ({ page }) => {
  await observeOutput(page);
  const editor = await openCode(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('setcpm(120)\n$: freq(450).s("sine").gain(0.35)');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  const background = () => page.evaluate(() => window.outputLevelNear!(450));
  await expect.poll(background, { intervals: [20, 40] }).toBeGreaterThan(-40);
  const baseline = (await background())!;
  // An incomplete edit leaves the last good music running.
  await source.press('Control+End');
  await page.keyboard.insertText('\n$: note("c4").s("sin');
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  await menu.getByRole('button', { name: /^(Play|Abspielen) sine$/ }).click();
  await expect.poll(() => page.evaluate(baseline => {
    const music = window.outputLevelNear!(450);
    const example = window.outputLevelNear!(261.63);
    return example > -48 && music > baseline - 18 && music < baseline - 7;
  }, baseline), { intervals: [20, 40], timeout: 3500 }).toBe(true);
  await expect.poll(background, { intervals: [20, 40], timeout: 4000 }).toBeGreaterThan(baseline - 2);

  await menu.getByRole('button', { name: /^(Play|Abspielen) sine$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(261.63)), { intervals: [20, 40] }).toBeGreaterThan(-48);
  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
  await expectSilentOutput(page, 600);

  await source.focus();
  await menu.getByRole('button', { name: /^(Play|Abspielen) sine$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(261.63)), { intervals: [20, 40] }).toBeGreaterThan(-48);
  await editor.getByRole('button', { name: /back to backstage|zurück.*backstage/i }).click();
  await expectSilentOutput(page, 600);
});
