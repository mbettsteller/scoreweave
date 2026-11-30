import { getSampleBuffer, getSampleInfo, registerSampleSource } from '@strudel/webaudio';
import c4 from '../tools/demo-audio/piano-c4.wav?url';
import ds4 from './assets/piano-ds4.wav?url';
import fs4 from './assets/piano-fs4.wav?url';
import a4 from './assets/piano-a4.wav?url';
import c5 from './assets/piano-c5.wav?url';

export const pianoSound = 'piano';
export const pianoRelease = 0.01;
const piano = { C4: [c4], 'D#4': [ds4], 'F#4': [fs4], A4: [a4], C5: [c5] };
let sampleRetry = 0;

registerSampleSource(pianoSound, piano);

export async function loadPianoSample(value: unknown) {
  const { url } = getSampleInfo(value, piano);
  try {
    return await getSampleBuffer(value, piano);
  } catch (error) {
    const sample = Object.values(piano).find(([current]) => current === url);
    if (sample) {
      // SuperDough retains failed loads by URL. Replace that key once even
      // when several pitches were waiting for the same sample.
      const retry = new URL(url, document.baseURI);
      retry.searchParams.set('retry', String(++sampleRetry));
      sample[0] = retry.href;
    }
    throw error;
  }
}
