import { test, type Page } from '@playwright/test';

declare global {
  interface Window {
    voiceMicrophoneTracks?: MediaStreamTrack[];
  }
}

export async function installVoiceMicrophone(page: Page, {
  frequency = 261.63, subsequentFrequency = frequency, amplitude = 0.04, refuseFirst = false, toneDuration = 1.1,
}: { frequency?: number; subsequentFrequency?: number; amplitude?: number; refuseFirst?: boolean; toneDuration?: number } = {}) {
  test.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Local-only test requires a test microphone.');
  await page.addInitScript(({ frequency, subsequentFrequency, amplitude, refuseFirst, toneDuration }) => {
    window.voiceMicrophoneTracks = [];
    let requests = 0;
    MediaDevices.prototype.getUserMedia = async () => {
      if (++requests === 1 && refuseFirst) throw new DOMException('Permission refused', 'NotAllowedError');
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = requests === 1 ? frequency : subsequentFrequency;
      volume.gain.value = 0;
      tone.connect(volume).connect(output);
      tone.start();
      await context.resume();

      const start = context.currentTime;
      volume.gain.setValueAtTime(amplitude, start + 0.42);
      volume.gain.setValueAtTime(0, start + 0.42 + toneDuration);
      tone.stop(start + 2.2);
      tone.onended = () => void context.close();

      window.voiceMicrophoneTracks!.push(...output.stream.getTracks());
      return output.stream;
    };
  }, { frequency, subsequentFrequency, amplitude, refuseFirst, toneDuration });
}
