import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { gotoInstrumentDemo } from './navigation';

async function failMicrophone(page: Page, name: string) {
  await page.addInitScript(name => {
    MediaDevices.prototype.getUserMedia = async () => { throw new DOMException('refused', name); };
  }, name);
}

async function tryRecording(page: Page) {
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: /Instrument demo|Instrumenten-Demo/ });
  await demo.locator('#demo-voice').click();
  return demo;
}

const refusals = [
  ['NotAllowedError', 'The microphone is blocked. Allow it in the browser settings, then try again.'],
  ['SecurityError', 'The microphone is blocked. Allow it in the browser settings, then try again.'],
  ['NotFoundError', 'No microphone found.'],
  ['NotReadableError', 'Another app is using the microphone. Close it and try again.'],
  ['AbortError', 'Another app is using the microphone. Close it and try again.'],
  ['OverconstrainedError', 'Your voice needs the microphone'],
] as const;

for (const [name, message] of refusals) {
  test(`says plainly what a ${name} from the microphone means`, async ({ page }) => {
    await failMicrophone(page, name);
    const demo = await tryRecording(page);
    await expect(demo.locator('#demo-microphone-status')).toHaveText(message);
    await expect(demo.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  });
}

test('says so when the page has no microphone API, as on an insecure origin', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  const demo = await tryRecording(page);
  await expect(demo.locator('#demo-microphone-status')).toHaveText("This browser can't record your voice.");
  await expect(demo.getByRole('button', { name: 'Try again', exact: true })).toBeHidden();
});

test('says so when the browser has no AudioWorklet', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(AudioContext.prototype, 'audioWorklet', { value: undefined }));
  const demo = await tryRecording(page);
  await expect(demo.locator('#demo-microphone-status')).toHaveText("This browser can't record your voice.");
});

test('says so when the capture worklet fails to load', async ({ page }) => {
  await installVoiceMicrophone(page);
  // A 404, a CSP block or a stale cached file all make addModule reject with an AbortError.
  await page.addInitScript(() => {
    AudioWorklet.prototype.addModule = () => Promise.reject(new DOMException('Unable to load a worklet module', 'AbortError'));
  });
  const demo = await tryRecording(page);
  await expect(demo.locator('#demo-microphone-status')).toHaveText("Recording didn't start. Try again.");
  await expect(demo.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(demo.locator('#demo-voice-recording')).toBeHidden();
});

test('gives up with a message when the microphone never answers', async ({ page }) => {
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = () => new Promise(() => {});
  });
  await page.clock.install();
  const demo = await tryRecording(page);
  await expect(demo.locator('#demo-voice-status')).toHaveText('Opening the microphone…');
  await page.clock.fastForward(61_000);
  await expect(demo.locator('#demo-microphone-status')).toHaveText('The microphone did not answer. Try again.');
  await expect(demo.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
});

test('says so when the recording holds only silence', async ({ page }) => {
  await installVoiceMicrophone(page, { amplitude: 0 });
  const demo = await tryRecording(page);
  await expect(demo.locator('#demo-microphone-status'))
    .toHaveText('We heard nothing. Check that the microphone is on, then try again.');
  await expect(demo.getByRole('button', { name: 'Use it' })).toBeHidden();
  await expect(demo.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
});

test.describe('with German controls', () => {
  test.use({ locale: 'de-DE' });

  test('explains a blocked microphone in German', async ({ page }) => {
    await failMicrophone(page, 'NotAllowedError');
    const demo = await tryRecording(page);
    await expect(demo.locator('#demo-microphone-status')).toHaveText(
      'Das Mikrofon ist gesperrt. Erlaube es in den Browser-Einstellungen und versuche es nochmal.',
    );
  });

  test('explains a silent recording in German', async ({ page }) => {
    await installVoiceMicrophone(page, { amplitude: 0 });
    const demo = await tryRecording(page);
    await expect(demo.locator('#demo-microphone-status')).toHaveText(
      'Wir haben nichts gehört. Prüfe, ob das Mikrofon an ist, und versuche es nochmal.',
    );
  });
});
