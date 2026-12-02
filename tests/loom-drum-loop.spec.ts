import { expect, test } from '@playwright/test';

const layouts = [
  {
    name: 'German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true,
    heading: 'Baue einen Beat', skip: 'Überspringen', stop: 'Stopp',
  },
  {
    name: 'English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false,
    heading: 'Build a beat', skip: 'Skip', stop: 'Stop',
  },
] as const;

for (const layout of layouts) {
  test.describe(layout.name, () => {
    test.use({ locale: layout.locale, viewport: layout.viewport, hasTouch: layout.hasTouch });

    for (const scheme of ['light', 'dark'] as const) {
      test(`weaves one stitch per active Drum Loop Slot in the ${scheme} scheme`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto('/');
        const open = page.getByRole('button', { name: layout.heading });
        await (layout.hasTouch ? open.tap() : open.click());
        const beat = page.getByRole('region', { name: layout.heading });
        const skip = beat.getByRole('button', { name: layout.skip, exact: true });
        await (layout.hasTouch ? skip.tap() : skip.click());
        const stop = beat.getByRole('button', { name: layout.stop, exact: true });
        await (layout.hasTouch ? stop.tap() : stop.click());

        const stitches = beat.locator('.drum-stitch');
        const thread = scheme === 'light' ? 'rgb(200, 35, 110)' : 'rgb(244, 122, 176)';
        const rest = 'rgba(0, 0, 0, 0)';
        const colors = [thread, rest, thread, thread, rest, rest, rest, thread];
        await expect(stitches).toHaveCount(colors.length);
        for (const [index, color] of colors.entries()) {
          await expect(stitches.nth(index)).toHaveCSS('background-color', color);
        }

        const sizes = await beat.locator('.drum-slot button').evaluateAll(buttons =>
          buttons.map(button => {
            const { width, height } = button.getBoundingClientRect();
            return Math.min(width, height);
          }));
        expect(sizes).toHaveLength(16);
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
        const overflow = await beat.evaluate(region =>
          [document.documentElement, region, region.querySelector('#drum-code')!]
            .map(element => element.scrollWidth - element.clientWidth));
        expect(overflow).toEqual([0, 0, 0]);
      });
    }
  });
}

test('pulls in only the newly enabled stitch with a short horizontal ease-out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Build a beat' }).click();
  const beat = page.getByRole('region', { name: 'Build a beat' });
  await beat.getByRole('button', { name: 'Skip', exact: true }).click();
  await beat.getByRole('button', { name: 'Stop', exact: true }).click();
  const rest = beat.getByRole('button', { name: 'Line 2, slot 1, Rest, change sound', exact: true });
  const stitches = beat.locator('.drum-stitch');
  const motion = () => stitches.evaluateAll(elements => elements.flatMap((element, index) =>
    element.getAnimations().map(animation => {
      const effect = animation.effect as KeyframeEffect;
      return {
        index,
        duration: effect.getComputedTiming().duration,
        easing: getComputedStyle(element).animationTimingFunction,
        transform: effect.getKeyframes().map(frame => frame.transform),
      };
    })));
  await expect(rest).toBeVisible();
  expect(await motion()).toEqual([]);
  await rest.click();
  const entered = await motion();
  expect(entered).toHaveLength(1);
  const [animation] = entered;
  expect(animation.index).toBe(1);
  expect(animation.duration).toBeGreaterThanOrEqual(120);
  expect(animation.duration).toBeLessThanOrEqual(700);
  expect(animation.easing).toBe('ease-out');
  expect(animation.transform).toEqual(['scaleX(0)', 'scaleX(1)']);
});

declare global {
  interface Window {
    loomDrumClock: { onset?: number; rendered: number; audibleOffset: number };
  }
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`tracks the audible step with reduced motion set to ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      const clock = window.loomDrumClock = { rendered: 0, audibleOffset: 0.02 } as Window['loomDrumClock'];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (when) {
        Reflect.apply(start, this, arguments);
        if (this.loop) clock.onset ??= when;
      };
      AudioContext.prototype.getOutputTimestamp = function () {
        clock.rendered = this.currentTime;
        return {
          contextTime: Math.min(this.currentTime, (clock.onset ?? 0) + clock.audibleOffset),
          performanceTime: performance.now(),
        };
      };
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Build a beat' }).click();
    const beat = page.getByRole('region', { name: 'Build a beat' });
    const grid = beat.getByRole('img', { name: '16 steps in a measure' });
    const shuttle = grid.locator('.drum-shuttle');
    await expect(shuttle).toBeVisible();
    await page.waitForFunction(() => {
      const { onset, rendered } = window.loomDrumClock;
      return onset !== undefined && rendered > onset + 0.45;
    });

    const sampleStep = (step: number, audibleOffset: number) => grid.evaluate(async (element, input) => {
      const center = (node: Element) => {
        const { left, width } = node.getBoundingClientRect();
        return left + width / 2;
      };
      window.loomDrumClock.audibleOffset = input.audibleOffset;
      const target = element.querySelector(`[data-step="${input.step}"]`)!;
      const marker = element.querySelector('.drum-shuttle')!;
      for (let frame = 0; frame < 180 && !target.hasAttribute('data-active'); frame++) {
        await new Promise(requestAnimationFrame);
      }
      const active = Number(element.querySelector('[data-active]')?.getAttribute('data-step'));
      const [glide] = marker.getAnimations();
      const start = center(marker);
      const destination = center(target);
      if (!glide) return { active, start, destination };
      const duration = Number(glide.effect?.getComputedTiming().duration);
      const easing = getComputedStyle(marker).transitionTimingFunction;
      glide.pause();
      glide.currentTime = duration / 2;
      const midpoint = center(marker);
      glide.finish();
      return { active, start, destination, duration, easing, midpoint, end: center(marker) };
    }, { step, audibleOffset });

    // At 112 BPM the first two sixteenths include 20 and 160 ms after onset.
    const first = await sampleStep(1, 0.02);
    expect(first.active).toBe(1);
    expect(Math.abs(first.start - first.destination)).toBeLessThan(1);

    const second = await sampleStep(2, 0.16);
    expect(second.active).toBe(2);
    if (reducedMotion === 'reduce') {
      expect(second.duration).toBeUndefined();
      expect(Math.abs(second.start - second.destination)).toBeLessThan(1);
      expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length))
        .toBe(0);
    } else {
      expect(second.duration).toBeGreaterThanOrEqual(120);
      expect(second.duration).toBeLessThan(134);
      expect(second.easing).toBe('ease-out');
      expect(second.midpoint).toBeGreaterThan(first.destination);
      expect(second.midpoint).toBeLessThan(second.destination);
      expect(Math.abs(second.end! - second.destination)).toBeLessThan(1);
    }

    expect((await sampleStep(16, 2.04)).active).toBe(16);
    const wrapped = await sampleStep(1, 2.16);
    expect(wrapped.active).toBe(1);
    expect(wrapped.duration).toBeUndefined();
    expect(Math.abs(wrapped.start - wrapped.destination)).toBeLessThan(1);

    await sampleStep(2, 2.31);
    await beat.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(grid.locator('[data-active]')).toHaveCount(0);
    const parked = await shuttle.boundingBox();
    expect(Math.abs(parked!.x + parked!.width / 2 - first.destination)).toBeLessThan(1);
  });
}
