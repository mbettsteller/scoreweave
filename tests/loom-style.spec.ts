import { expect, test, type Page } from '@playwright/test';

const screens = [
  { name: 'German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false },
];

const schemes = [
  { colorScheme: 'light', ground: 'rgb(245, 239, 225)' },
  { colorScheme: 'dark', ground: 'rgb(18, 22, 52)' },
] as const;

const backstage = /^(Give the beat a voice\.|Gib dem Beat eine Stimme\.)$/;
const demo = /^(Instrument demo|Instrumenten-Demo)$/;
const tune = /^(Write a tune|Schreibe eine Melodie)$/;
const drums = /^(Build a beat|Baue einen Beat)$/;
const exercises = /^(Exercises|Übungen)$/;
const pitch = 'C-major phrase';
const rhythm = /^(Quarter notes and quarter rests|Viertelnoten und Viertelpausen)$/;
const reading = /^(Read three notes|Drei Noten lesen)$/;

async function open(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name, exact: true }).click();
}

async function visibleOrange(page: Page) {
  return page.locator('body').evaluate(body => {
    // The three approved fabric neutrals have warm hue angles despite their low chroma.
    const fabric = new Set(['245,239,225', '237,228,207', '251,247,236']);
    const orange = new Set<string>();
    for (const element of body.querySelectorAll('*')) {
      if (!element.getClientRects().length) continue;
      const style = getComputedStyle(element);
      if (style.visibility !== 'visible') continue;
      for (const sample of [style.color, style.backgroundColor, style.backgroundImage,
        style.borderTopColor, style.outlineColor, style.fill, style.stroke]) {
        for (const match of sample.matchAll(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g)) {
          const [red, green, blue] = match.slice(1, 4).map(Number);
          if (match[4] === '0' || red <= green || green <= blue || fabric.has([red, green, blue].join(','))) {
            continue;
          }
          const hue = 60 * (green - blue) / (red - blue);
          if (hue >= 15 && hue < 45) orange.add(match[0]);
        }
      }
    }
    return [...orange];
  });
}

for (const screen of screens) {
  for (const scheme of schemes) {
    test.describe(`Loom on the ${screen.name} in ${scheme.colorScheme}`, () => {
      test.use({ locale: screen.locale, viewport: screen.viewport, hasTouch: screen.hasTouch,
        colorScheme: scheme.colorScheme });

      test('uses the self-hosted Loom fonts on the wordmark, interface and code', async ({ page, request }) => {
        const fonts = new Set<string>();
        const retired = new Set<string>();
        page.on('request', asset => {
          if (asset.resourceType() === 'font') fonts.add(asset.url());
          if (/barlow|backstage-microphone/i.test(asset.url())) retired.add(asset.url());
        });
        await page.goto('/');
        await expect(page.getByText('Staffweave', { exact: true })).toHaveCSS('font-family', /Bricolage Grotesque/);
        await expect(page.locator('body')).toHaveCSS('font-family', /^Figtree,/);
        await open(page, exercises);
        const code = page.locator('code:visible').first();
        await expect(code).toHaveCSS('font-family', /JetBrains Mono/);
        await page.evaluate(async () => {
          await Promise.all(['750 16px "Bricolage Grotesque"', '400 16px Figtree', '400 16px "JetBrains Mono"']
            .map(font => document.fonts.load(font, 'ÄÖÜäöüßŁ')));
        });
        const loaded = await page.evaluate(() => Array.from(document.fonts)
          .filter(font => font.status === 'loaded').map(font => font.family.replaceAll('"', '')));
        expect(loaded).toEqual(expect.arrayContaining(['Bricolage Grotesque', 'Figtree', 'JetBrains Mono']));
        expect(fonts.size).toBe(3);
        for (const url of fonts) {
          expect(new URL(url).origin).toBe(new URL(page.url()).origin);
          const asset = await request.get(url);
          await expect(asset).toBeOK();
          const bytes = await asset.body();
          expect(bytes.subarray(0, 4).toString('ascii')).toBe('wOF2');
          expect(bytes.length).toBeLessThan(100_000);
        }
        expect([...retired]).toEqual([]);
      });

      test('presents the main actions as stitched buttons with thumb-sized targets', async ({ page }) => {
        await page.goto('/');
        const primary = page.getByRole('button', { name: /^(Record my voice|Meine Stimme aufnehmen)$/ });
        const secondary = page.getByRole('button', { name: tune });
        await expect(primary).toBeInViewport({ ratio: 1 });
        await expect(primary).toHaveCSS('background-color', 'rgb(200, 35, 110)');
        for (const control of [primary, secondary]) {
          const box = (await control.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(await control.evaluate(button => getComputedStyle(button, '::after').borderTopStyle)).toBe('dashed');
        }

        if (!screen.hasTouch) {
          await primary.evaluate(button => Promise.all(button.getAnimations().map(animation => animation.finished)));
          const box = (await primary.boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await expect.poll(async () => (await primary.boundingBox())!.y - box.y).toBeCloseTo(2);
          await page.mouse.move(0, 0);
          await page.mouse.up();
        }

        await open(page, demo);
        const play = page.getByRole('button', { name: /^(Play|Abspielen)$/, exact: true });
        await expect(play).toHaveCSS('background-color', 'rgb(11, 122, 119)');
        expect(await play.evaluate(button => getComputedStyle(button, '::after').borderTopStyle)).toBe('dashed');
      });

      test('keeps the system scheme, typography and keyboard focus across views', async ({ page }) => {
        async function expectGround(view: string | RegExp) {
          const heading = page.getByRole('heading', { name: view, exact: true });
          await expect(heading).toBeVisible();
          await expect(heading).toHaveCSS('font-family', /Bricolage Grotesque/);
          await expect(page.locator('body')).toHaveCSS('background-color', scheme.ground);
          if (screen.hasTouch) {
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width);
          }
          expect(await visibleOrange(page)).toEqual([]);
          const credits = page.getByRole('link', { name: 'Licenses and credits' });
          await page.keyboard.press('Tab');
          await credits.focus();
          await expect(credits).toHaveCSS('outline-color', 'rgb(244, 196, 48)');
        }

        await page.goto('/');
        await expectGround(backstage);

        await open(page, demo);
        await expectGround(demo);
        await open(page, reading);
        await expect(page.getByRole('group', { name: /^(Your answer|Deine Antwort)$/ })).toBeVisible();
        await expectGround(reading);

        await page.goto('/');
        await open(page, tune);
        await expectGround(tune);

        await page.goto('/');
        await open(page, drums);
        await expectGround(drums);

        await page.goto('/');
        await open(page, exercises);
        await expectGround(pitch);
        await open(page, /^(Practice note naming|Notennamen üben)$/);
        await expectGround(/^(Name this note|Wie heißt diese Note\?)$/);
        await open(page, /^(Back to lesson|Zurück zur Lektion)$/);
        await open(page, /^(Open rhythm lesson|Rhythmuslektion öffnen)$/);
        await expectGround(rhythm);
        await open(page, /^(Practice rhythm symbols|Rhythmuszeichen üben)$/);
        await expectGround(/^(Identify the symbol|Bestimme das Zeichen)$/);
      });
    });
  }
}
