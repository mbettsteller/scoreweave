import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';

for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test.describe(`start page keep, ${viewport.width}x${viewport.height}, English`, () => {
    test.use({ viewport, hasTouch: true, locale: 'en-US' });

    test('a recorded voice offers Keep my voice next to Another take, which opens the keep step', async ({ page }) => {
      await installVoiceMicrophone(page);
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Keep my voice', exact: true })).toBeHidden();
      await page.getByRole('button', { name: 'Record my voice' }).tap();
      await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Stop', exact: true }).tap();

      const keepStep = page.getByRole('button', { name: 'Keep my voice', exact: true });
      await expect(page.getByRole('button', { name: 'Another take' })).toBeInViewport({ ratio: 1 });
      await expect(keepStep).toBeInViewport({ ratio: 1 });
      await keepStep.tap();

      const demo = page.getByRole('region', { name: 'Instrument demo' });
      const keep = demo.getByRole('button', { name: 'Keep my voice on this device' });
      await expect(keep).toBeInViewport({ ratio: 1 });
      await keep.tap();
      await demo.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).tap();
      await expect(demo.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' }))
        .toHaveAttribute('aria-pressed', 'true');
    });
  });
}
