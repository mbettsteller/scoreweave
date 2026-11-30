import { expect, test } from '@playwright/test';
import { gotoInstrumentDemo } from './navigation';

test.use({ launchOptions: { ignoreDefaultArgs: ['--mute-audio'] } });

test('plays the instrument demo aloud and opens Write a tune', async ({ browserName, page }) => {
  test.skip(browserName !== 'chromium', 'Uses Chromium’s audible-tab indicator.');
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await expect(demo.getByRole('heading', { name: 'Instrument demo' })).toBeVisible();

  const session = await page.context().newCDPSession(page);
  // Chromium records a sample whenever a tab starts producing audible output.
  const audibleStarts = async () => {
    const { histograms } = await session.send('Browser.getHistograms', {
      query: 'Media.Audible.ConcurrentTabsWhenStarting',
    });
    return histograms[0]?.count ?? 0;
  };
  const beforePlay = await audibleStarts();
  await demo.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(audibleStarts).toBeGreaterThan(beforePlay);

  await demo.getByRole('button', { name: 'Write a tune' }).click();
  await expect(page.getByRole('heading', { name: 'Write a tune' })).toBeVisible();
});
