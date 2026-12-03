import { expect, test, type Locator, type Page } from '@playwright/test';
import { evaluateLearningCode, learningCodeNeedsAsync } from '../src/staff-band/strudel';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

async function writeCode(page: Page, textbox: Locator, code: string) {
  await textbox.press('Control+a');
  await page.keyboard.insertText(code);
}

test('plays saved Tidal code when its parser finishes loading without an edit', async ({ page }) => {
  await observeOutput(page);
  await page.addInitScript(source => {
    localStorage.setItem('scoreweave.learning-editor.code', source);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    Reflect.set(globalThis, '__releaseTidalParser', release);
    for (const key of ['instantiateStreaming', 'instantiate'] as const) {
      const instantiate = WebAssembly[key];
      Reflect.set(WebAssembly, key, (...args: unknown[]) => {
        Reflect.set(globalThis, '__tidalParserWaiting', true);
        return held.then(() => Reflect.apply(instantiate, WebAssembly, args));
      });
    }
  }, 'setcps(0.5)\n$: tidal\x60note "a4" # s "sine"\x60');

  const editor = await gotoLearningEditor(page);
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__tidalParserWaiting'))).toBe(true);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await page.evaluate(() => Reflect.get(globalThis, '__releaseTidalParser')());
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);
  await expect(editor.getByRole('status').filter({ hasText: /hs2js not ready/i })).toHaveCount(0);
});

test('uses the pinned synchronous Mondo parser for its tagged template', () => {
  const source = '$: mondo\x60s hh*8\x60';
  expect(learningCodeNeedsAsync(source)).toBe(false);
  const result = evaluateLearningCode(source);
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(8);
});

test('applies the newest slider value when an async revision finishes', async ({ page }) => {
  let releaseMap!: () => void;
  const held = new Promise<void>(resolve => { releaseMap = resolve; });
  await page.route(/\/sounds\/[^?#]+\.json(?:\?|$)/, route => route.fulfill({ json: {} }));
  await page.route('**/slider-map.json', async route => {
    await held;
    await route.fulfill({ json: {} });
  });

  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  await writeCode(page, textbox, '$: note("a4").s("sine").gain(slider(0.2,0,1))');
  const slider = editor.getByRole('slider');
  await expect(slider).toHaveValue('0.2');
  await textbox.press('Control+Home');
  const requested = page.waitForRequest('**/slider-map.json');
  await page.keyboard.insertText("samples('/slider-map.json')\n" + '// "Loaded revision"\n');
  try {
    await requested;
    await slider.evaluate(element => {
      if (!(element instanceof HTMLInputElement)) throw new Error('Expected a range input');
      element.value = '0.7';
      element.dispatchEvent(new Event('input'));
    });
    await expect(textbox).toContainText('slider(0.7');
  } finally {
    releaseMap();
  }
  await expect(page).toHaveTitle(/^Loaded revision · /);
  await expect(slider).toHaveValue('0.7');
});

test('Skip keeps async sample code and loads its map through the editor route', async ({ page }) => {
  const routed = '/sounds/raw.githubusercontent.com/review-fixture/samples/main/strudel.json';
  await page.route(/\/sounds\/[^?#]+\.json(?:\?|$)/, route => route.fulfill({ json: {} }));
  const direct: string[] = [];
  await page.route('https://raw.githubusercontent.com/review-fixture/**', route => {
    direct.push(route.request().url());
    return route.abort();
  });

  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  const loading = page.waitForRequest(request => new URL(request.url()).pathname === routed);
  await writeCode(page, textbox, "samples('github:review-fixture/samples')\n"
    + '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()');
  await loading;
  await editor.getByRole('button', { name: /^(Skip|Überspringen)$/ }).click();
  await expect(textbox).toContainText('samples(');
  await expect(textbox).toContainText('c4 f4 g4 a4');
  expect(direct).toEqual([]);
});

test('Skip never calls the vendor sample loader through an alias', async ({ page }) => {
  const routed = '/sounds/raw.githubusercontent.com/review-fixture/alias-samples/main/strudel.json';
  await page.route(/\/sounds\/[^?#]+\.json(?:\?|$)/, route => route.fulfill({ json: {} }));
  const direct: string[] = [];
  await page.route('https://raw.githubusercontent.com/review-fixture/**', route => {
    direct.push(route.request().url());
    return route.fulfill({ json: {}, headers: { 'Access-Control-Allow-Origin': '*' } });
  });

  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  const firstMap = page.waitForRequest(request => new URL(request.url()).pathname === routed);
  await writeCode(page, textbox, "const loadMap = samples\nloadMap('github:review-fixture/alias-samples')\n"
    + '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()');
  await firstMap;
  const revisedMap = page.waitForRequest(request => new URL(request.url()).pathname === routed);
  await editor.getByRole('button', { name: /^(Skip|Überspringen)$/ }).click();
  await revisedMap;
  await expect(textbox).toContainText('c4 f4 g4 a4');
  expect(direct).toEqual([]);
});
