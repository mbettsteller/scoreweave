import { expect, test } from '@playwright/test';

const pages = [
  { path: '/legal/impressum.html', english: 'Legal notice', german: 'Impressum' },
  { path: '/legal/datenschutz.html', english: 'Privacy notice', german: 'Datenschutzerklärung' },
];

for (const [locale, impressum, privacy] of [['en-US', 'Legal notice', 'Privacy'], ['de-DE', 'Impressum', 'Datenschutz']]) {
  test.describe(`footer in ${locale}`, () => {
    test.use({ locale });

    test('links both legal pages by name', async ({ page }) => {
      await page.goto('/');
      const footer = page.locator('footer').last();
      await expect(footer.getByRole('link', { name: impressum, exact: true })).toHaveAttribute('href', './legal/impressum.html');
      await expect(footer.getByRole('link', { name: privacy, exact: true })).toHaveAttribute('href', './legal/datenschutz.html');
    });
  });
}

for (const entry of pages) {
  test(`${entry.path} is a static English and German page that names Scoreloom`, async ({ page }) => {
    await page.goto(entry.path);
    await expect(page).toHaveTitle(/Scoreloom/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const english = page.locator('section[lang="en"]');
    const german = page.locator('section[lang="de"]');
    await expect(english.getByRole('heading', { level: 1, name: entry.english })).toBeVisible();
    await expect(german.getByRole('heading', { level: 1, name: entry.german })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Scoreloom' })).toHaveAttribute('href', '../index.html');
    expect(await page.locator('body').innerText()).not.toMatch(/score\s?weave/i);
  });
}

test('the Impressum marks name and service address as a placeholder until they are known', async ({ page }) => {
  await page.goto('/legal/impressum.html');
  for (const lang of ['en', 'de']) {
    const section = page.locator(`section[lang="${lang}"]`);
    await expect(section.locator('[data-placeholder="name"]')).toContainText('PLACEHOLDER');
    await expect(section.locator('[data-placeholder="address"]')).toContainText('PLACEHOLDER');
  }
});

test('the Datenschutz page says what is logged and that code, pieces and voices stay on the device', async ({ page }) => {
  await page.goto('/legal/datenschutz.html');
  const english = await page.locator('section[lang="en"]').innerText();
  expect(english).toMatch(/IP address/);
  expect(english).toMatch(/server log/i);
  expect(english).toMatch(/microphone audio never leaves the device/i);
  expect(english).toMatch(/code, pieces and voices stay on the device/i);
  expect(english).toMatch(/localStorage/);
  expect(english).toMatch(/IndexedDB/);
  expect(english).toMatch(/service worker/i);
  const german = await page.locator('section[lang="de"]').innerText();
  expect(german).toMatch(/IP-Adresse/);
  expect(german).toMatch(/Server-Logs/);
  expect(german).toMatch(/Mikrofonton verlässt das Gerät nie/);
  expect(german).toMatch(/localStorage/);
  expect(german).toMatch(/IndexedDB/);
  expect(german).toMatch(/Service Worker/);
});

test('the legal pages ship in the offline app shell', async ({ request }) => {
  const worker = await request.get('/service-worker.js');
  const text = await worker.text();
  expect(text).toContain('legal/impressum.html');
  expect(text).toContain('legal/datenschutz.html');
});
