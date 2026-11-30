import type { Page } from '@playwright/test';

type VoiceMeasurement = {
  onsetLevel: number;
  audibleLevel: number;
  quietForMs: number;
};

declare global {
  interface Window {
    measureVoiceOutput?: (measurement: VoiceMeasurement) => void;
    voiceOutputDuration?: Promise<number>;
  }
}

export async function observeVoiceOutput(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    let measure: ((event: AudioProcessingEvent) => void) | undefined;

    AudioNode.prototype.connect = function (
      this: AudioNode,
      destination: AudioNode | AudioParam,
      output = 0,
      input = 0,
    ) {
      if (destination instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        // A silent side branch receives PCM blocks from the real output bus.
        const probe = this.context.createScriptProcessor(1024, 1, 1);
        probe.onaudioprocess = event => measure?.(event);
        Reflect.apply(connect, this, [probe, output]);
        Reflect.apply(connect, probe, [destination]);
      }
      return Reflect.apply(connect, this, [
        destination, output, ...(destination instanceof AudioNode ? [input] : []),
      ]);
    } as typeof connect;

    window.measureVoiceOutput = ({ onsetLevel, audibleLevel, quietForMs }) => {
      window.voiceOutputDuration = new Promise(resolve => {
        let start: number | undefined;
        let end: number | undefined;
        const timeout = window.setTimeout(finish, 3000);
        function finish() {
          window.clearTimeout(timeout);
          measure = undefined;
          resolve(start === undefined || end === undefined ? 0 : end - start);
        }
        measure = ({ inputBuffer, playbackTime }) => {
          const samples = inputBuffer.getChannelData(0);
          const framesPerMs = inputBuffer.sampleRate / 1000;
          const framesPerWindow = Math.round(framesPerMs * 4);
          for (let startFrame = 0; startFrame < samples.length; startFrame += framesPerWindow) {
            const endFrame = Math.min(startFrame + framesPerWindow, samples.length);
            let energy = 0;
            for (let frame = startFrame; frame < endFrame; frame++) {
              energy += samples[frame] ** 2;
            }
            const level = Math.sqrt(energy / (endFrame - startFrame));
            const time = playbackTime * 1000 + startFrame / framesPerMs;
            if (start === undefined && level > onsetLevel) start = time;
            if (start !== undefined && level > audibleLevel) end = playbackTime * 1000 + endFrame / framesPerMs;
            if (end !== undefined && time - end >= quietForMs) {
              finish();
              return;
            }
          }
        };
      });
    };
  });
}

export async function voiceDuration(
  page: Page,
  action: () => Promise<void>,
  options: VoiceMeasurement = { onsetLevel: 0.1, audibleLevel: 0.1, quietForMs: 32 },
) {
  await page.evaluate(options => window.measureVoiceOutput!(options), options);
  await action();
  return page.evaluate(() => window.voiceOutputDuration!);
}
