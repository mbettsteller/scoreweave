import { getSoundIndex } from '@strudel/core';
import { getFontBufferSource } from '@strudel/soundfonts';
import { getLoadedBuffer, getSampleBuffer, getSampleInfo, type SampleBank, type SoundTrigger } from '@strudel/webaudio';

type SoundData = {
  samples?: SampleBank;
  fonts?: string[];
  tables?: string[];
};

export type EditorSoundDefinition = { onTrigger: SoundTrigger; data: SoundData };
type Load = { key: string; run: () => Promise<unknown> };

function sampleLoad(sound: EditorSoundDefinition, value: Record<string, unknown>, context: AudioContext): Load | undefined {
  const { samples, fonts, tables } = sound.data;
  if (samples) {
    const { url } = getSampleInfo(value, samples);
    if (!getLoadedBuffer(url)) return { key: url, run: () => getSampleBuffer(value, samples) };
  } else if (fonts?.length) {
    const index = getSoundIndex(Number(value.n), fonts.length);
    const font = fonts[index];
    return { key: JSON.stringify([font, value.note, value.freq]), run: () => getFontBufferSource(font, value, context) };
  } else if (tables?.length) {
    const { url } = getSampleInfo(value, tables);
    return {
      key: url,
      async run() {
        // SuperDough keeps wavetable frames in its worklet. Initialize them using
        // a disconnected voice, then let the transport schedule the audible voice.
        const voice = await sound.onTrigger(context.currentTime + 60, { ...value, duration: 0.01 }, () => {}, 1);
        voice?.stop(context.currentTime);
      },
    };
  }
}

const loads = new WeakMap<EditorSoundDefinition, Map<string, { ready: boolean; promise: Promise<unknown> }>>();

export function requestEditorSound(sound: EditorSoundDefinition, value: Record<string, unknown>, context: AudioContext) {
  const load = sampleLoad(sound, value, context);
  if (!load) return;
  let cache = loads.get(sound);
  if (!cache) loads.set(sound, cache = new Map());
  const cached = cache.get(load.key);
  if (cached) return cached.ready ? undefined : { key: load.key, promise: cached.promise };
  const entry = { ready: false, promise: load.run().then(() => { entry.ready = true; }) };
  cache.set(load.key, entry);
  return { key: load.key, promise: entry.promise };
}
