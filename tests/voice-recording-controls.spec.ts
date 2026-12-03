import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('explains Voice Sound privacy before recording and lets the learner retry after microphone refusal', async ({ page }) => {
  await installVoiceMicrophone(page, { refuseFirst: true });
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const voice = demo.getByRole('button', { name: 'My voice', exact: true });
  const active = demo.locator('#demo-staff [data-active]');
  const retry = demo.getByRole('button', { name: 'Try again', exact: true });
  const privacy = demo.getByText('Your voice stays on this device.');

  await expect(privacy).toBeVisible();
  await expect(voice).toHaveAccessibleDescription('Your voice stays on this device.');
  await voice.click();
  await expect(demo.getByText('The microphone is blocked. Allow it in the browser settings, then try again.')).toBeVisible();
  await expect(privacy).toBeVisible();
  await expect(voice).toBeEnabled();
  await expect(retry).toBeEnabled();

  await demo.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(active).toHaveAttribute('data-note', '1');
  await expect(demo.getByRole('img', { name: 'Piano' })).toHaveAttribute('data-sounding', 'C4');
  await demo.getByRole('radio', { name: 'Marimba' }).check();
  await expect(demo.getByRole('img', { name: 'Marimba' })).toHaveAttribute('data-sounding', /.+/);

  await retry.click();
  await expect(demo.getByText('The microphone is blocked. Allow it in the browser settings, then try again.')).toBeHidden();
  await expect(demo.getByText('Recording… 2')).toBeVisible();
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page, 250);
  await demo.getByRole('button', { name: 'Use it' }).click();
  await expect(voice).toHaveAttribute('aria-pressed', 'true');
  await expect(active).toHaveAttribute('data-note', '1');
});

test.describe('German touch controls', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('stops the music for a new recording and replaces the Voice Sound only on use', async ({ page }) => {
    await installVoiceMicrophone(page, { subsequentFrequency: 329.63 });
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    const voice = demo.getByRole('button', { name: 'Meine Stimme', exact: true });
    const newRecording = demo.getByRole('button', { name: 'Neue Aufnahme', exact: true });
    const useIt = demo.getByRole('button', { name: 'Verwenden' });
    const active = demo.locator('#demo-staff [data-active]');
    const hearPitch = (frequency: number) => expect.poll(async () => (
      Math.abs(await outputPitch(page) - frequency) < 8
    ), { intervals: [16, 32], timeout: 500 }).toBe(true);

    await expect(newRecording).toBeHidden();
    await voice.tap();
    await useIt.tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await expect(newRecording).toBeVisible();
    await newRecording.tap();
    await expect(demo.getByText('Aufnahme… 2')).toBeVisible();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page, 250);
    await expect(useIt).toBeVisible();
    await hearPitch(330);

    await demo.getByRole('button', { name: 'Abspielen', exact: true }).tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await hearPitch(262);
    await expect(voice).toHaveAttribute('aria-pressed', 'true');

    await newRecording.tap();
    await useIt.tap();
    await expect(active).toHaveAttribute('data-note', '1');
    await hearPitch(330);
  });
});

test.describe('small phone screen', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test('brings Use it into view when the recording finishes', async ({ page }) => {
    await installVoiceMicrophone(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrument demo' });
    await demo.getByRole('button', { name: 'My voice', exact: true }).tap();
    const useIt = demo.getByRole('button', { name: 'Use it' });
    await expect(useIt).toBeVisible();
    await expect(useIt).toBeInViewport({ ratio: 1 });
  });
});

test.describe('tall German phone, where the controls end near the bottom of the screen', () => {
  test.use({ locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true });

  test('shows the learner that the microphone is opening', async ({ page }) => {
    await page.addInitScript(() => {
      MediaDevices.prototype.getUserMedia = () => new Promise(() => {});
    });
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await demo.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();
    await expect(demo.getByText('Mikrofon wird geöffnet…')).toBeInViewport({ ratio: 1 });
  });

  test('shows why the microphone did not work and the retry button', async ({ page }) => {
    await page.addInitScript(() => {
      MediaDevices.prototype.getUserMedia = async () => { throw new DOMException('refused', 'NotAllowedError'); };
    });
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await demo.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();
    await expect(demo.getByText('Das Mikrofon ist gesperrt.', { exact: false })).toBeInViewport({ ratio: 1 });
    await expect(demo.getByRole('button', { name: 'Nochmal versuchen', exact: true })).toBeInViewport({ ratio: 1 });
  });

  test('brings the keep button into view when the demo opens with a voice recorded on the start page', async ({ page }) => {
    await installVoiceMicrophone(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Meine Stimme aufnehmen' }).tap();
    await expect(page.getByRole('button', { name: 'Stopp', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Instrumenten-Demo', exact: true }).tap();
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await expect(demo.getByRole('button', { name: 'Meine Stimme', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(demo.getByRole('button', { name: 'Meine Stimme auf diesem Gerät behalten' })).toBeInViewport({ ratio: 1 });
  });

  test('brings the keep button into view after Verwenden', async ({ page }) => {
    await installVoiceMicrophone(page);
    await gotoInstrumentDemo(page);
    const demo = page.getByRole('region', { name: 'Instrumenten-Demo' });
    await demo.getByRole('button', { name: 'Meine Stimme', exact: true }).tap();
    await demo.getByRole('button', { name: 'Verwenden' }).tap();
    await expect(demo.getByRole('button', { name: 'Meine Stimme auf diesem Gerät behalten' })).toBeInViewport({ ratio: 1 });
  });
});
