import { expect, test, type Locator } from '@playwright/test';
import { expectReadableText } from './loom-assertions';
import { gotoInstrumentDemo, gotoPitchLesson } from './navigation';

const screens = [
  { name: 'German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false },
];

const tuneName = /^(Write a tune|Schreibe eine Melodie)$/;
const ink = 'rgb(27, 33, 82)';
const saffron = 'rgb(244, 196, 48)';

async function expectSwatch(choice: Locator) {
  await expect(choice).toHaveCSS('background-color', saffron);
  await expect(choice).toHaveCSS('color', ink);
  expect(await choice.evaluate(element => getComputedStyle(element, '::before').backgroundImage))
    .toContain('repeating-conic-gradient');
  await expectReadableText(choice);
}

async function expectTargetSizes(controls: Locator) {
  for (const control of await controls.all()) {
    const box = (await control.boundingBox())!;
    const name = await control.evaluate(element => element.getAttribute('aria-label') || element.textContent?.trim());
    expect(box.width, name).toBeGreaterThanOrEqual(43.99);
    expect(box.height, name).toBeGreaterThanOrEqual(43.99);
  }
}

async function expectPanelFit(view: Locator) {
  const overflows = await view.evaluate(root => {
    const elements = [root, ...root.querySelectorAll('section, pre, fieldset, [class$="-scroll"]')];
    return elements.filter(element => {
      if (!element.getClientRects().length) return false;
      const { overflowX, overflowY } = getComputedStyle(element);
      if (overflowX === 'clip') return false;
      return element.scrollWidth > element.clientWidth
        || (['auto', 'scroll'].includes(overflowY) && element.scrollHeight > element.clientHeight);
    }).map(element => element.id || element.localName);
  });
  expect(overflows).toEqual([]);
}

async function expectLayout(first: Locator, second: Locator, stacked: boolean) {
  const firstBox = (await first.boundingBox())!;
  const secondBox = (await second.boundingBox())!;
  if (stacked) {
    expect(secondBox.y).toBeGreaterThanOrEqual(firstBox.y + firstBox.height);
  } else {
    expect(secondBox.x).toBeGreaterThanOrEqual(firstBox.x + firstBox.width);
    expect(secondBox.y).toBeLessThan(firstBox.y + firstBox.height);
  }
}

for (const screen of screens) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`Loom Exercises on the ${screen.name} in ${colorScheme}`, () => {
      test.use({ locale: screen.locale, viewport: screen.viewport, hasTouch: screen.hasTouch, colorScheme });
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
      });

      test('marks Melody and Drum Loop code with their own colors and preserves the source', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('button', { name: /^(Build a beat|Baue einen Beat)$/ }).click();
        const drums = '$: s("bd ~")\n$: s("~ cp")\n$: s("hh")\n$: s("~ sd")';
        const choose = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: /^(Import|Importieren)$/ }).press('Enter');
        await (await choose).setFiles({ name: 'drums.txt', mimeType: 'text/plain', buffer: Buffer.from(drums) });
        await page.getByRole('group', { name: /^(Choose a picture|Wähle ein Bild)$/ })
          .getByRole('button', { name: /^(Cat|Katze)$/ }).press('Enter');
        await expect(page.getByRole('group', { name: /^(Kept beats|Gespeicherte Beats)$/ })).toBeVisible();

        await page.goto('/');
        await page.getByRole('button', { name: tuneName }).click();
        const tune = page.getByRole('region', { name: tuneName });
        await tune.getByRole('button', { name: /^(Stop|Stopp)$/, exact: true }).press('Enter');
        const cat = tune.getByRole('radio', { name: /^(Cat|Katze)$/ });
        await cat.check();
        const code = tune.getByRole('region', { name: /^(Strudel code|Strudel-Code)$/ }).locator('code');
        const melody = '$: note("<[c4 c4 c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()';
        await expect.poll(() => code.textContent()).toBe(`${melody}\n${drums}`);
        const selectedSource = await code.evaluate(element => {
          const selection = document.getSelection()!;
          selection.selectAllChildren(element);
          const text = selection.toString();
          selection.removeAllRanges();
          return text;
        });
        expect(selectedSource).toBe(`${melody}\n${drums}`);
        const melodyLine = code.getByText(melody, { exact: true });
        await expect(melodyLine).toHaveCSS('color', 'rgb(63, 208, 195)');
        await expectReadableText(melodyLine);
        for (const line of drums.split('\n')) {
          const drumLine = code.getByText(line, { exact: true });
          await expect(drumLine).toHaveCSS('color', 'rgb(244, 122, 176)');
          await expectReadableText(drumLine);
        }
        await expectSwatch(cat.locator('..'));
        await expectSwatch(tune.getByRole('radio', { name: /^(Piano|Klavier)$/ }).locator('..'));
        const staff = tune.getByRole('group', { name: /^(Two measures in 4\/4|Zwei Takte im Viervierteltakt)$/ });
        await expectLayout(staff, tune.getByRole('group', { name: 'Instrument', exact: true }), screen.hasTouch);
        // Staff Band audition targets follow its separate engraving geometry.
        await expectTargetSizes(tune.locator('button:visible:not(.staff-band button)'));
        await expectTargetSizes(tune.getByRole('radio').locator('..'));
        await expectReadableText(tune.getByRole('heading', { level: 1 }));
        await expectReadableText(tune.getByRole('button', { name: /^(Copy code|Code kopieren)$/ }));
        await expectPanelFit(tune);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width);
      });

      test('fits the pitch staff, keys, and readable pattern on the screen', async ({ page }) => {
        await gotoPitchLesson(page);
        const lesson = page.locator('#lesson');
        const staff = lesson.getByRole('region', { name: 'Staff', exact: true });
        const piano = lesson.getByRole('region', { name: 'Piano', exact: true });
        const keys = piano.getByRole('button');
        await expect(keys).toHaveCount(8);
        await expect(staff.getByRole('button')).toHaveCount(8);
        await expectTargetSizes(lesson.getByRole('button').or(lesson.getByRole('combobox')));
        await expectLayout(staff, piano, screen.hasTouch);

        const key = keys.first();
        await expectReadableText(key);
        await key.press('Space');
        await expect(key).toHaveAttribute('aria-pressed', 'true');
        await expect(key).toHaveCSS('background-color', saffron);
        await expect(key).toHaveCSS('color', ink);
        const pattern = lesson.getByRole('region', { name: 'Strudel pattern' }).locator('code');
        const token = pattern.getByText('c4', { exact: true });
        await expect(pattern).toHaveCSS('font-family', /JetBrains Mono/);
        await expect(token).toHaveCSS('background-color', saffron);
        await expect(token).toHaveCSS('color', ink);
        for (const text of [token, pattern, lesson.getByText('Select a note or piano key', { exact: false }),
          lesson.getByRole('button', { name: 'Play phrase' })]) {
          await expectReadableText(text);
        }
        await expectPanelFit(lesson);
        await lesson.getByRole('button', { name: /^(Practice note naming|Notennamen üben)$/ }).press('Enter');
        const practice = page.getByRole('region', { name: /^(Name this note|Wie heißt diese Note\?)$/ });
        const answer = practice.getByRole('combobox');
        await expect(answer).toBeVisible();
        await expectTargetSizes(practice.getByRole('button').or(answer));
        await expectReadableText(answer);
        await expectPanelFit(practice);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width);
      });

      test('keeps the Rhythm Exercise and its prediction choices readable and in reach', async ({ page }) => {
        await gotoPitchLesson(page);
        await page.getByRole('button', { name: /^(Open rhythm lesson|Rhythmuslektion öffnen)$/ }).click();
        const rhythm = page.getByRole('region', { name: /^(Quarter notes and quarter rests|Viertelnoten und Viertelpausen)$/ });
        await rhythm.getByRole('button', { name: /^(Beat 1, quarter note|Schlag 1, Viertelnote)$/ }).press('Space');
        await rhythm.getByRole('button', { name: /^(Beat 2, quarter rest|Schlag 2, Viertelpause)$/ }).press('Space');
        const choice = rhythm.getByRole('checkbox', { name: /^(Beat 1|Schlag 1)$/ });
        await choice.check();
        await expectSwatch(choice.locator('..'));
        const pattern = rhythm.locator('code');
        await expect(pattern).toHaveCSS('font-family', /JetBrains Mono/);
        await expectReadableText(pattern);
        await expectReadableText(rhythm.getByRole('heading', { level: 1 }));
        await expectReadableText(rhythm.locator('#rhythm-instruction'));
        await expectReadableText(rhythm.getByRole('button', { name: /^(Listen and compare|Anhören und vergleichen)$/ }));
        await expectTargetSizes(rhythm.getByRole('button').and(rhythm.locator(':visible')));
        await expectTargetSizes(rhythm.getByRole('checkbox').locator('..'));
        const pitchChange = rhythm.getByRole('region', { name: /^(Pitch change|Tonhöhe ändern)$/ });
        await expectLayout(pattern, pitchChange, screen.hasTouch);
        await expectPanelFit(rhythm);
        await rhythm.getByRole('button', { name: /^(Practice rhythm symbols|Rhythmuszeichen üben)$/ }).press('Enter');
        const practice = rhythm.getByRole('region', { name: /^(Identify the symbol|Bestimme das Zeichen)$/ });
        const answer = practice.getByRole('button', { name: /^(Quarter note|Viertelnote)$/ });
        await expect(answer).toBeVisible();
        await expectTargetSizes(practice.getByRole('button'));
        await expectReadableText(answer);
        await expectPanelFit(practice);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width);
      });

      test('fits the Reading Detour score and answer controls on the screen', async ({ page }) => {
        await gotoInstrumentDemo(page);
        const reading = /^(Read three notes|Drei Noten lesen)$/;
        await page.getByRole('button', { name: reading }).click();
        const detour = page.getByRole('region', { name: reading });
        const answers = detour.getByRole('group', { name: /^(Your answer|Deine Antwort)$/ });
        const notes = answers.getByRole('button');
        await expect(notes).toHaveCount(7);
        await expectTargetSizes(detour.getByRole('button'));
        await expectLayout(detour.locator('.demo-score-scroll'), answers, screen.hasTouch);
        await expectReadableText(detour.getByRole('heading'));
        await expectReadableText(notes.first());
        await notes.first().press('Space');
        const noteName = detour.getByRole('status').filter({ hasText: /^C$/ });
        await expect(noteName).toBeVisible();
        await expectReadableText(noteName);
        await expectPanelFit(detour);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width);
      });
    });
  }
}
