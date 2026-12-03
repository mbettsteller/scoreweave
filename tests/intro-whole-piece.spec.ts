import { expect, test, type Page } from '@playwright/test';
import { de } from '../src/locales/de';
import { en } from '../src/locales/en';
import { openLearningEditor } from './navigation';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'parallel' });

const tempo = 'setcpm(112/4)';
const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const drum = '$: s("bd ~ sd ~, hh*8")';
const bass = '$: note("c2 ~ g2 ~").s("bass")';
const roomMelody = melody.replace('._staff()', '.room(0.5)._staff()');
const fasterDrum = drum.replace('hh*8', 'hh*16');

declare global {
  interface Window {
    introWetLevel?: () => number;
  }
}

async function observeReverb(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    const taps: Array<{ analyser: AnalyserNode; samples: Float32Array<ArrayBuffer> }> = [];
    window.introWetLevel = () => Math.max(0, ...taps.map(({ analyser, samples }) => {
      analyser.getFloatTimeDomainData(samples);
      return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    }));
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (this instanceof ConvolverNode && args[0] instanceof AudioNode) {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 512;
        Reflect.apply(connect, this, [analyser]);
        taps.push({ analyser, samples: new Float32Array(analyser.fftSize) });
      }
      return Reflect.apply(connect, this, args);
    } as typeof connect;
  });
}

async function loadIntro(page: Page, section?: Window['__introStart']) {
  await observeOutput(page, 'audible');
  // Go starts the real audio clock with the named section's preceding lines in place.
  if (section) await page.addInitScript(value => { window.__introStart = value; }, section);
  await page.goto('/');
}

async function startIntro(page: Page, hasTouch: boolean) {
  const go = page.getByRole('button', { name: hasTouch ? 'Los' : 'Go', exact: true });
  if (hasTouch) await go.tap();
  else await go.click();
}

function codeIn(page: Page) {
  return page.getByRole('textbox', { name: /Strudel[ -]code/i });
}

const layouts = [
  { title: 'German phone', locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true, copy: de },
  { title: 'English desktop', locale: 'en-US', viewport: { width: 1440, height: 900 }, hasTouch: false, copy: en },
] as const;

for (const { title, copy, ...screen } of layouts) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`Intro piece on the ${title} in ${colorScheme}`, () => {
      test.use({ ...screen, colorScheme });

      for (const [section, line] of [['melody', melody], ['drum', drum], ['bass', bass]] as const) {
        test(`adds the ${section} line, announces it and plays it on the beat`, async ({ page }) => {
          await loadIntro(page, section);
          await startIntro(page, screen.hasTouch);

          const source = codeIn(page);
          await expect(source).toContainText(tempo);
          await expect(source).toContainText(line, { timeout: 12_000 });
          await expect(page.locator('#intro-label')).toHaveText(copy.intro.lines[section]);
          const label = source.getByText(copy.intro.lines[section], { exact: true });
          await expect(label).toBeVisible();
          const above = await label.boundingBox();
          const below = await source.locator('.cm-line').filter({ hasText: line }).boundingBox();
          expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y + 1);
          await expect(page.getByRole('group', { name: copy.staffBand.name, exact: true })).toBeVisible();
          await expect(page.getByRole('img', { name: copy.intro.pianoRoll, exact: true })).toBeVisible();
          await expect(page.getByRole('alert')).toHaveCount(0);

          if (section === 'melody') {
            expect(await drumOutputStepTone(page, 0, 261.63)).toBeGreaterThan(0.005);
            expect(await drumOutputStepTone(page, 4, 329.63)).toBeGreaterThan(0.005);
          }
          if (section === 'drum') {
            await expect(page.getByRole('img', { name: copy.learningEditor.blocks.drumPattern(5), exact: true }))
              .toBeVisible();
            const beforeKick = await drumOutputStepTone(page, 32, 70);
            expect(await drumOutputStepTone(page, 64, 70)).toBeGreaterThan(beforeKick + 0.005);
          }
          if (section === 'bass') {
            const beforeBass = await drumOutputStepTone(page, 34, 65.41);
            expect(await drumOutputStepTone(page, 66, 65.41)).toBeGreaterThan(beforeBass + 0.005);
          }
        });
      }

      test('renders the grown code and sounds the extra offbeat hats', async ({ page }) => {
        await observeReverb(page);
        await loadIntro(page, 'growth');
        await startIntro(page, screen.hasTouch);

        const source = codeIn(page);
        expect(await page.evaluate(() => window.introWetLevel!())).toBe(0);
        await expect(source).toContainText(roomMelody, { timeout: 10_000 });
        await expect.poll(() => page.evaluate(() => window.introWetLevel!()), { intervals: [20, 40] })
          .toBeGreaterThan(0.001);
        await expect(source).toContainText(fasterDrum, { timeout: 12_000 });
        await expect(source).toContainText(bass);
        // Find the brief hat transient on either side of the PCM beat estimate.
        // The scan stays clear of the neighboring sixteenths.
        const onset = { fromMs: -56, toMs: 56 };
        const before = await drumOutputSteps(page, 64, 8, 12, onset);
        const after = await drumOutputSteps(page, 96, 8, 12, onset);
        const offbeatAttack = (steps: typeof before) => [1, 3, 5, 7].reduce((sum, index) => sum + steps[index].attack, 0);
        expect(offbeatAttack(after)).toBeGreaterThan(offbeatAttack(before) + 0.002);
      });

      test('fades melody and bass while drums and the final code remain', async ({ page }) => {
        test.setTimeout(38_000);
        await loadIntro(page, 'growth');
        await startIntro(page, screen.hasTouch);

        const source = codeIn(page);
        await expect(source).toContainText(roomMelody, { timeout: 10_000 });
        await expect(source).toContainText(fasterDrum, { timeout: 12_000 });
        await expect(source).toContainText(bass);
        const codeLines = () => source.locator('.cm-line').allTextContents();
        const initialCode = await codeLines();
        // Compare the same notes and drum pattern two measures apart.
        const melodyLevel = await drumOutputStepTone(page, 137, 392, 10_000);
        const bassLevel = await drumOutputStepTone(page, 137, 98);
        const lateMelodyLevel = await drumOutputStepTone(page, 169, 392);
        const lateBassLevel = await drumOutputStepTone(page, 169, 98);
        expect(melodyLevel).toBeGreaterThan(0.005);
        expect(bassLevel).toBeGreaterThan(0.005);
        expect(lateMelodyLevel).toBeLessThan(melodyLevel);
        expect(lateBassLevel).toBeLessThan(bassLevel);
        expect(await codeLines()).toEqual(initialCode);
        const lateHits = await drumOutputSteps(page, 172, 2);
        expect(lateHits[0].attack).toBeGreaterThan(0.001);
        await expect(page.getByRole('heading', { name: copy.backstage.heading, exact: true })).toBeVisible();
        await page.getByRole('button', { name: copy.backstage.stop, exact: true }).click();
        await expectSilentOutput(page, 500);
      });

      test('shows complete announced lines with reduced motion and plays every part offline', async ({ page, context }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await loadIntro(page, 'bass');
        await expect(page.getByRole('button', { name: screen.hasTouch ? 'Los' : 'Go', exact: true })).toBeEnabled();
        await expect(codeIn(page)).not.toContainText(bass);
        const requests: string[] = [];
        page.on('request', request => requests.push(request.url()));
        await context.setOffline(true);
        await startIntro(page, screen.hasTouch);

        await expect(codeIn(page)).toContainText(bass, { timeout: 1000 });
        await expect(page.locator('#intro-label')).toHaveText(copy.intro.lines.bass);
        const strip = page.getByRole('img', { name: copy.learningEditor.blocks.drumPattern(5), exact: true });
        await expect(strip).toBeVisible();
        await expect(strip.locator('.drum-shuttle')).toBeHidden();
        expect(await drumOutputStepTone(page, 4, 329.63)).toBeGreaterThan(0.005);
        const beforeBass = await drumOutputStepTone(page, 34, 65.41);
        await expect.poll(() => page.evaluate(() => window.drumOutputStepTone?.(66, 65.41) ?? 0), { timeout: 12_000 })
          .toBeGreaterThan(beforeBass + 0.005);
        expect(await drumOutputStepTone(page, 64, 70)).toBeGreaterThan(0.005);
        expect(requests).toEqual([]);
      });
    });
  }
}

test('the final code can be played in Code with the portable piano roll', async ({ page }) => {
  await page.addInitScript(() => { window.__introStart = 'fade'; });
  await page.goto('/');
  const source = codeIn(page);
  await expect(source).toContainText(roomMelody);
  const portableCode = (await source.locator('.cm-line').allTextContents()).join('\n').replace('._staff(', '._pianoroll(');
  await page.getByRole('button', { name: 'Skip', exact: true }).click();

  const editor = await openLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  await textbox.press('Control+a');
  await page.keyboard.insertText(portableCode);
  await expect(textbox).toContainText('._pianoroll()');
  await expect(editor.getByRole('img', { name: en.learningEditor.pianoRoll, exact: true })).toBeVisible();
});

test('plays the whole piece from Go through the fade into Backstage at real speed', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The full real-time run is covered in Chromium.');
  test.setTimeout(110_000);
  await observeOutput(page);
  await page.goto('/');
  await startIntro(page, false);

  const source = codeIn(page);
  await expect(source).toContainText(melody, { timeout: 22_000 });
  await expect(source).toContainText(drum, { timeout: 24_000 });
  await expect(source).toContainText(bass, { timeout: 24_000 });
  await expect(source).toContainText(roomMelody, { timeout: 30_000 });
  await expect(source).toContainText(fasterDrum, { timeout: 12_000 });
  await expect(page.getByRole('heading', { name: en.backstage.heading, exact: true }))
    .toBeVisible({ timeout: 35_000 });
  await page.getByRole('button', { name: en.backstage.stop, exact: true }).click();
  await expectSilentOutput(page, 500);
  await page.reload();
  await expect(page.getByRole('heading', { name: en.backstage.heading, exact: true })).toBeVisible();
});
