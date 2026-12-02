import { expect, type Locator } from '@playwright/test';

export function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [red, green, blue] = Array.from(color.matchAll(/\d+/g), channel => Number(channel[0]) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const low = Math.min(luminance(foreground), luminance(background));
  const high = Math.max(luminance(foreground), luminance(background));
  return (high + 0.05) / (low + 0.05);
}

export async function expectReadableText(locator: Locator) {
  const { foreground, background } = await locator.evaluate(element => {
    let panel: Element | null = element;
    while (panel && getComputedStyle(panel).backgroundColor === 'rgba(0, 0, 0, 0)') panel = panel.parentElement;
    return { foreground: getComputedStyle(element).color, background: getComputedStyle(panel!).backgroundColor };
  });
  expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
}

export async function expectTouchTargets(controls: Locator) {
  const bounds = [];
  // Bounding boxes can differ by a fraction of a CSS pixel across engines.
  const minimum = 44 - 0.01;
  for (const control of await controls.all()) {
    const name = await control.evaluate(element => element.getAttribute('aria-label') || element.textContent?.trim());
    const box = await control.boundingBox();
    if (!box) throw new Error(`Missing touch target bounds for ${name}`);
    expect(box.width, name).toBeGreaterThanOrEqual(minimum);
    expect(box.height, name).toBeGreaterThanOrEqual(minimum);
    bounds.push(box);
  }
  return bounds;
}
