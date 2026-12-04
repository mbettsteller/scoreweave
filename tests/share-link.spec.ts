import { expect, test, type Browser, type Page } from '@playwright/test';
import { appOrigin, seenIntroState } from './first-visit';
import { openLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

async function writeCode(page: Page, code: string) {
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(code);
  return editor;
}

async function shareFrom(page: Page, code: string) {
  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();
  await writeCode(page, code);
  await editor.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(editor.getByText(/Link copied/)).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

async function friend(browser: Browser) {
  const context = await browser.newContext({
    storageState: seenIntroState(appOrigin),
    serviceWorkers: 'block',
  });
  return { context, page: await context.newPage() };
}

test.describe('Share link', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'clipboard permissions are Chromium only');

  test('round trip: the shared code opens and plays the same, and no request carries it', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const code = 'setcpm(120)\n$: note("a4").s("sine")';
    const link = await shareFrom(page, code);
    expect(new URL(link).hash).toMatch(/^#share=/);

    const { context: friendContext, page: friendPage } = await friend(browser);
    const requests: string[] = [];
    friendPage.on('request', request => requests.push(request.url() + (request.postData() ?? '')));
    await observeOutput(friendPage);
    await friendPage.goto(link);
    const editor = friendPage.getByRole('region', { name: 'Code', exact: true });
    await expect(editor).toBeVisible();
    await expect.poll(async () => (await editor.locator('.cm-line').allTextContents()).join('\n')).toBe(code);
    expect(friendPage.url()).not.toContain('#share=');
    await editor.getByRole('button', { name: 'Play', exact: true }).click();
    await expect.poll(async () => Math.abs(await outputPitch(friendPage) - 440), { intervals: [20, 40], timeout: 4000 }).toBeLessThan(10);
    expect(requests.join('\n')).not.toContain('sine');
    expect(requests.join('\n')).not.toContain(link.split('#share=')[1].split('&')[0]);
    await friendContext.close();
  });

  test('asks before it replaces existing code, and keeps it on Cancel', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const link = await shareFrom(page, 'setcpm(120)\n$: note("a4").s("sine")');
    const { context: friendContext, page: friendPage } = await friend(browser);
    await friendPage.goto('/');
    const own = await openLearningEditor(friendPage);
    await own.getByRole('textbox').click();
    await writeCode(friendPage, '// my own piece');
    const dialogs: string[] = [];
    await friendPage.goto('about:blank');
    friendPage.once('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    await friendPage.goto(link);
    await expect(own).toBeVisible();
    expect(dialogs).toHaveLength(1);
    await expect.poll(async () => (await own.locator('.cm-line').allTextContents()).join('\n')).toBe('// my own piece');
    await friendPage.goto('about:blank');
    friendPage.once('dialog', async dialog => { await dialog.accept(); });
    await friendPage.goto(link);
    await expect.poll(async () => (await own.locator('.cm-line').allTextContents()).join('\n')).toContain('note("a4")');
    await friendContext.close();
  });

  test('voice names become piano and a note says so', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const link = await shareFrom(page, 'setcpm(120)\n$: note("g4").s("my_voice")');
    const { context: friendContext, page: friendPage } = await friend(browser);
    await friendPage.goto(link);
    const editor = friendPage.getByRole('region', { name: 'Code', exact: true });
    await expect.poll(async () => (await editor.locator('.cm-line').allTextContents()).join('\n')).toBe('setcpm(120)\n$: note("g4").s("piano")');
    await expect(editor.getByText(/own voices play as piano/)).toBeVisible();
    await friendContext.close();
  });

  test('a voice name not kept on this device still becomes piano, in the link and on the clipboard', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const link = await shareFrom(page, 'setcpm(120)\n$: note("g4").s("voice_cat")');
    const { context: friendContext, page: friendPage } = await friend(browser);
    await friendPage.goto(link);
    const friendEditor = friendPage.getByRole('region', { name: 'Code', exact: true });
    await expect.poll(async () => (await friendEditor.locator('.cm-line').allTextContents()).join('\n')).toBe('setcpm(120)\n$: note("g4").s("piano")');
    await expect(friendEditor.getByText(/own voices play as piano/)).toBeVisible();
    await friendContext.close();

    await page.goto('/');
    const editor = await openLearningEditor(page);
    await editor.getByRole('textbox').click();
    await writeCode(page, '$: note("g4").s("voice_cat")');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('$: note("g4").s("piano")');
  });

  test('says plainly that an unreadable link could not be read', async ({ browser }) => {
    const { context, page } = await friend(browser);
    await page.goto('/#share=%%%');
    await expect(page.getByRole('region', { name: 'Code', exact: true }).getByText(/could not be read/)).toBeVisible();
    await context.close();
  });

  test('Share in German is Teilen', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/#share=' + Buffer.from('$: s("bd")').toString('base64url'));
    await expect(page.getByRole('button', { name: 'Teilen', exact: true })).toBeVisible();
    await context.close();
  });
});
