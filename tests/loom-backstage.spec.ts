import { expect, test, type Locator } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';

const magenta = 'rgb(200, 35, 110)';
const saffron = 'rgb(244, 196, 48)';

function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [red, green, blue] = Array.from(color.matchAll(/\d+/g), channel => Number(channel[0]) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const low = Math.min(luminance(foreground), luminance(background));
  const high = Math.max(luminance(foreground), luminance(background));
  return (high + 0.05) / (low + 0.05);
}

async function expectReadableText(locator: Locator) {
  const { foreground, background } = await locator.evaluate(element => {
    let panel: Element | null = element;
    while (panel && getComputedStyle(panel).backgroundColor === 'rgba(0, 0, 0, 0)') panel = panel.parentElement;
    return { foreground: getComputedStyle(element).color, background: getComputedStyle(panel!).backgroundColor };
  });
  expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
}

async function expectWovenChip(locator: Locator, background: string) {
  await expect(locator).toHaveCSS('background-color', background);
  await expect(locator).toHaveCSS('border-top-width', '2px');
  const swatch = await locator.evaluate(element => getComputedStyle(element, '::before').backgroundImage);
  expect(swatch).toContain('gradient');
  const bounds = (await locator.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  await expectReadableText(locator);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Backstage in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme, locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true });

    test('keeps the German recording patch in reach and opens out across a wide screen', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      const record = page.getByRole('button', { name: 'Meine Stimme aufnehmen' });
      const heading = page.getByRole('heading', { level: 1 });
      await expect(record).toBeInViewport({ ratio: 1 });
      await expect(record).toHaveCSS('background-color', magenta);
      expect(await record.evaluate(element => getComputedStyle(element, '::after').borderStyle)).toBe('dashed');
      expect(await record.evaluate(element => element.getAnimations().length)).toBe(0);
      await expectReadableText(record);
      await expectReadableText(heading);
      await expectReadableText(page.locator('#backstage-invitation'));
      await expectReadableText(page.locator('#backstage-marimba'));
      const phoneHeading = (await heading.boundingBox())!;
      expect((await record.boundingBox())!.y).toBeGreaterThan(phoneHeading.y + phoneHeading.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(async () => {
        const title = (await heading.boundingBox())!;
        const action = (await record.boundingBox())!;
        return action.x > title.x + title.width && action.y < title.y + title.height;
      }).toBe(true);
      const overflowing = await page.getByRole('region', { name: await heading.innerText() }).evaluate(region =>
        [...region.querySelectorAll<HTMLElement>('*')].filter(element => {
          const { overflowX, overflowY } = getComputedStyle(element);
          return (['scroll', 'auto'].includes(overflowX) && element.scrollWidth > element.clientWidth)
            || (['scroll', 'auto'].includes(overflowY) && element.scrollHeight > element.clientHeight);
        }).map(element => element.id || element.localName),
      );
      expect(overflowing).toEqual([]);
    });

    test('marks Voice Sound effects and Drum Loop choices with readable woven swatches', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await installVoiceMicrophone(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Meine Stimme aufnehmen' }).tap();
      const cloth = colorScheme === 'light' ? 'rgb(251, 247, 236)' : 'rgb(27, 33, 82)';
      const echo = page.getByRole('button', { name: 'Echo', exact: true });
      const original = page.getByRole('button', { name: 'Original', exact: true });
      await expectWovenChip(echo, cloth);
      await expectWovenChip(original, saffron);
      await echo.tap();
      await expect(echo).toHaveAttribute('aria-pressed', 'true');
      await expectWovenChip(echo, saffron);
      await expectWovenChip(original, cloth);

      const opening = page.getByRole('radio', { name: 'Schlagzeug vom Anfang' });
      const none = page.getByRole('radio', { name: 'Ohne Schlagzeug' });
      await expect(opening).toBeChecked();
      await expectWovenChip(opening.locator('..'), saffron);
      await expectWovenChip(none.locator('..'), cloth);
      await opening.press('ArrowRight');
      await expect(none).toBeFocused();
      await expect(none).toBeChecked();
      await expectWovenChip(none.locator('..'), saffron);
      await expectWovenChip(opening.locator('..'), cloth);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

      await page.getByRole('button', { name: 'Stopp', exact: true }).tap();
      const replay = page.getByRole('button', { name: 'Erneut abspielen' });
      await expect(replay).toHaveCSS('background-color', 'rgb(11, 122, 119)');
      await expectReadableText(replay);
    });
  });
}

test('rises into view once when motion is enabled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', event => {
      if (!(event.target instanceof HTMLElement) || event.target.id !== 'backstage-primary') return;
      const starts = Number(document.documentElement.dataset.recordAnimations ?? 0);
      document.documentElement.dataset.recordAnimations = String(starts + 1);
    });
  });
  await page.goto('/');
  const record = page.getByRole('button', { name: 'Record my voice' });
  const documentRoot = page.locator('html');
  await expect(documentRoot).toHaveAttribute('data-record-animations', '1');
  await expect.poll(() => record.evaluate(element => element.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await page.getByRole('button', { name: 'Instrument demo' }).press('Enter');
  await page.getByRole('button', { name: 'Back to Backstage' }).press('Enter');
  await expect(record).toBeVisible();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(documentRoot).toHaveAttribute('data-record-animations', '1');
});

test('repaints the visible Voice Sound waveform in the active lapis thread', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await installVoiceMicrophone(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Instrument demo' }).press('Enter');
  await page.getByRole('button', { name: 'My voice', exact: true }).press('Enter');
  const start = page.getByRole('slider', { name: 'Start of sound' });
  const waveform = page.locator('#demo-voice-trim canvas');
  await expect(start).toBeVisible();
  await start.press('ArrowRight');
  const startValue = await start.getAttribute('aria-valuenow');

  const paintedColor = () => waveform.evaluate((canvas: HTMLCanvasElement) => {
    const columnPeaks = canvas.getContext('2d')!
      .getImageData(0, canvas.height / 2, canvas.width, 1).data;
    for (let index = 0; index < columnPeaks.length; index += 4) {
      if (columnPeaks[index + 3] !== 255) continue;
      return `rgb(${[...columnPeaks.subarray(index, index + 3)].join(', ')})`;
    }
    return null;
  });

  for (const [scheme, lapis] of [['light', 'rgb(46, 91, 186)'], ['dark', 'rgb(143, 176, 245)']] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect.poll(paintedColor).toBe(lapis);
    const waveformGround = await waveform.locator('..').evaluate(element => getComputedStyle(element).backgroundColor);
    expect(contrast(lapis, waveformGround)).toBeGreaterThanOrEqual(3);
    const handle = await start.evaluate(element => getComputedStyle(element, '::before').backgroundColor);
    expect(handle).toBe(lapis);
    await expect(start).toHaveAttribute('aria-valuenow', startValue!);
  }
});
