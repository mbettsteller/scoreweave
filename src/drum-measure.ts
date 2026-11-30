import { registerSampleSource } from '@strudel/webaudio';
import bd from './assets/drums/bd.wav?url';
import sd from './assets/drums/sd.wav?url';
import hh from './assets/drums/hh.wav?url';
import cp from './assets/drums/cp.wav?url';
import { drumMeasureDuration, drumStepCount, drumSteps, type DrumLoop, type DrumSound } from './drum-loop';

const drumUrls = { bd, sd, hh, cp };
const levels = { bd: 0.58, sd: 0.51, hh: 0.30, cp: 0.46 };
for (const [sound, url] of Object.entries(drumUrls)) registerSampleSource(sound, [url]);

export const drumStepDuration = drumMeasureDuration / drumStepCount;
const drumMeasurePeakLimit = 0.85;
const cutFade = 0.005;

async function loadDrum(context: AudioContext, sound: DrumSound) {
  const response = await fetch(drumUrls[sound]);
  if (!response.ok) throw new Error(`Drum sample request failed (${response.status})`);
  return context.decodeAudioData(await response.arrayBuffer());
}

export type DrumMeasureSteps = readonly (readonly { readonly sound: DrumSound }[])[];

function renderMeasure(context: AudioContext, samples: Map<DrumSound, AudioBuffer>, steps: DrumMeasureSteps, peakLimit: number) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, Math.round(sampleRate * drumMeasureDuration), sampleRate);
  const output = buffer.getChannelData(0);
  steps.forEach((hits, step) => {
    const offset = Math.round(step * drumStepDuration * sampleRate);
    for (const { sound } of hits) {
      const input = samples.get(sound)!.getChannelData(0);
      const frames = Math.min(input.length, output.length - offset);
      const fadeFrames = frames < input.length ? Math.round(cutFade * sampleRate) : 0;
      for (let frame = 0; frame < frames; frame++) {
        const fade = fadeFrames === 0 ? 1 : Math.min(1, (frames - 1 - frame) / fadeFrames);
        output[offset + frame] += input[frame] * levels[sound] * fade;
      }
    }
  });
  let peak = 0;
  for (const sample of output) peak = Math.max(peak, Math.abs(sample));
  if (peak > peakLimit) {
    const gain = peakLimit / peak;
    for (let frame = 0; frame < output.length; frame++) output[frame] *= gain;
  }
  return buffer;
}

export function createDrumMeasureSource(context: BaseAudioContext, buffer: AudioBuffer) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  // Preserve the 112 BPM measure length even when it falls between audio frames.
  source.playbackRate.value = buffer.duration / drumMeasureDuration;
  source.loop = true;
  return source;
}

const renderers = new WeakMap<AudioContext, ReturnType<typeof createDrumRenderer>>();

function createDrumRenderer(context: AudioContext) {
  const samples = new Map<DrumSound, AudioBuffer>();
  const loading = new Map<DrumSound, Promise<void>>();

  function missingSamples(steps: DrumMeasureSteps) {
    const sounds = new Set(steps.flatMap(hits => hits.map(hit => hit.sound)));
    return [...sounds].filter(sound => !samples.has(sound));
  }

  async function loadSamples(sounds: DrumSound[]) {
    await Promise.all(sounds.map(sound => {
      let pending = loading.get(sound);
      if (!pending && !samples.has(sound)) {
        pending = loadDrum(context, sound).then(buffer => {
          samples.set(sound, buffer);
        }).finally(() => loading.delete(sound));
        loading.set(sound, pending);
      }
      return pending;
    }));
  }

  function prepare(steps: DrumMeasureSteps) {
    const missing = missingSamples(steps);
    if (missing.length) return loadSamples(missing);
  }

  function prefetch() {
    return loadSamples(Object.keys(drumUrls) as DrumSound[]).catch(() => {});
  }

  function render(steps: DrumMeasureSteps, peakLimit = drumMeasurePeakLimit) {
    return renderMeasure(context, samples, steps, peakLimit);
  }

  return { prepare, prefetch, render };
}

export function getDrumRenderer(context: AudioContext) {
  let renderer = renderers.get(context);
  if (!renderer) {
    renderer = createDrumRenderer(context);
    renderers.set(context, renderer);
  }
  return renderer;
}

export async function prepareDrumMeasure(context: AudioContext, loop: DrumLoop, peakLimit: number) {
  const renderer = getDrumRenderer(context);
  const steps = drumSteps(loop);
  await renderer.prepare(steps);
  return renderer.render(steps, peakLimit);
}
