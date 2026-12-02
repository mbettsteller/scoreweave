import { expect, test, type Locator } from '@playwright/test';
import { expectReadableText } from './loom-assertions';
import { gotoInstrumentDemo } from './navigation';
import { installVoiceMicrophone } from './voice-microphone';

const screens = [
  { name: 'German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false },
];

const saffron = 'rgb(244, 196, 48)';
const ink = 'rgb(27, 33, 82)';
const demoName = /^(Instrument demo|Instrumenten-Demo)$/;
const pianoName = /^(Piano|Klavier)$/;

async function expectReadableTargets(controls: Locator) {
  for (const control of await controls.all()) {
    const { width, height } = (await control.boundingBox())!;
    const label = await control.evaluate(element => element.getAttribute('aria-label') || element.textContent?.trim());
    expect(width, label).toBeGreaterThanOrEqual(44);
    expect(height, label).toBeGreaterThanOrEqual(44);
    await expectReadableText(control);
  }
}

async function expectDemoFit(demo: Locator, width: number) {
  expect(await demo.evaluate(region => [region, ...region.querySelectorAll('*')]
    .filter(element => element instanceof HTMLElement && element.clientWidth > 0)
    .filter(element => element.scrollWidth > element.clientWidth)
    .map(element => element.id || element.localName))).toEqual([]);
  expect(await demo.page().evaluate(() => document.documentElement.scrollWidth)).toBe(width);
}

for (const screen of screens) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`Instrument Demo on the ${screen.name} in ${colorScheme}`, () => {
      test.use({ locale: screen.locale, viewport: screen.viewport, hasTouch: screen.hasTouch, colorScheme });
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
      });

      test('fits the score and offers readable, touch-sized instrument swatches', async ({ page }) => {
        await gotoInstrumentDemo(page);
        const demo = page.getByRole('region', { name: demoName });
        const piano = demo.getByRole('radio', { name: pianoName });
        const marimba = demo.getByRole('radio', { name: 'Marimba' });
        const pianoArt = demo.getByRole('img', { name: pianoName });
        const marimbaArt = demo.getByRole('img', { name: 'Marimba' });
        await expect(piano).toBeChecked();
        await expect(pianoArt).toBeVisible();
        await expect(marimbaArt).toBeHidden();
        await expectDemoFit(demo, screen.viewport.width);

        const choices = demo.getByRole('radio').locator('..');
        await expectReadableTargets(choices.or(demo.getByRole('button')));
        const unselected = colorScheme === 'light' ? 'rgb(251, 247, 236)' : 'rgb(27, 33, 82)';
        await expect(piano.locator('..')).toHaveCSS('background-color', saffron);
        await expect(marimba.locator('..')).toHaveCSS('background-color', unselected);
        for (const choice of await choices.all()) {
          expect(await choice.evaluate(element => getComputedStyle(element, '::before').backgroundImage))
            .toContain('repeating-conic-gradient');
        }

        if (screen.hasTouch) await marimba.locator('..').tap();
        else await piano.press('ArrowRight');
        await expect(marimba).toBeChecked();
        await expect(marimbaArt).toBeVisible();
        await expect(pianoArt).toBeHidden();
        await expect(marimba.locator('..')).toHaveCSS('background-color', saffron);
        await expect(piano.locator('..')).toHaveCSS('background-color', unselected);
        await expectReadableTargets(choices);
        await expectDemoFit(demo, screen.viewport.width);
      });

      test('stitches the instrument illustrations and highlights the sounding pitch without motion', async ({ page }) => {
        await gotoInstrumentDemo(page);
        const demo = page.getByRole('region', { name: demoName });
        const play = demo.getByRole('button', { name: /^(Play|Abspielen)$/ });
        const stop = demo.getByRole('button', { name: /^(Stop|Stopp)$/ });
        const frame = colorScheme === 'light' ? ink : 'rgb(12, 15, 38)';

        for (const name of [pianoName, 'Marimba']) {
          await demo.getByRole('radio', { name }).check();
          const illustration = demo.getByRole('img', { name });
          const appearance = await illustration.evaluate(element => ({
            background: getComputedStyle(element).backgroundColor,
            stitch: getComputedStyle(element, '::before').borderStyle,
          }));
          expect(appearance).toEqual({ background: frame, stitch: 'dashed' });

          await play.press('Enter');
          await expect(illustration).toHaveAttribute('data-sounding', /[A-G]4/);
          await expect(illustration.locator('[data-struck]')).toHaveCSS('background-color', saffron);
          expect(await illustration.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
          await stop.press('Enter');
          await expect(illustration).not.toHaveAttribute('data-sounding');
        }
      });

      test('keeps the Voice Sound draft and playable keys fitted and readable', async ({ page }) => {
        await installVoiceMicrophone(page);
        await gotoInstrumentDemo(page);
        const demo = page.getByRole('region', { name: demoName });
        const voiceName = /^(My voice|Meine Stimme)$/;
        const voice = demo.getByRole('button', { name: voiceName });
        await voice.click();
        const useVoice = demo.getByRole('button', { name: /^(Use it|Verwenden)$/ });
        await expect(useVoice).toBeVisible();
        await expectReadableTargets(demo.getByRole('button').or(demo.getByRole('slider')));
        await expectDemoFit(demo, screen.viewport.width);

        await useVoice.click();
        await expect(voice).toHaveAttribute('aria-pressed', 'true');
        await expect(voice).toHaveCSS('background-color', saffron);
        await expectReadableText(voice);
        await demo.getByRole('button', { name: /^(Stop|Stopp)$/ }).press('Enter');
        const keys = demo.getByRole('group', { name: voiceName }).getByRole('button');
        await expect(keys).toHaveText(['C', 'D', 'E', 'F', 'G', 'A']);
        const cloth = colorScheme === 'light' ? 'rgb(251, 247, 236)' : ink;
        await expect(keys.first()).toHaveCSS('background-color', cloth);
        await expectReadableTargets(keys);
        await expectDemoFit(demo, screen.viewport.width);

        const g = keys.filter({ hasText: 'G' });
        if (screen.hasTouch) await g.tap();
        else await g.press('Space');
        await expect(g).toHaveAttribute('data-struck', '');
        await expect(g).toHaveCSS('background-color', saffron);
        await expect(g).toHaveCSS('color', ink);
      });
    });
  }
}
