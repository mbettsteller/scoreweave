import { getSoundIndex } from '@strudel/core';
import { getFontBufferSource } from '@strudel/soundfonts';
import { getLoadedBuffer, getSampleBuffer, getSampleInfo, type SampleBank, type SoundTrigger } from '@strudel/webaudio';
import { routeSoundURL, soundfontRoot } from './sound-sources';

type SoundData = {
  samples?: SampleBank;
  fonts?: string[];
  tables?: string[];
};

export type EditorSoundDefinition = { onTrigger: SoundTrigger; data: SoundData };
type Load = { key: string; url: string; run: () => Promise<unknown>; renew: () => void };
let retryId = 0;
const failedLoads = new Set<() => void>();

function renewSample(bank: SampleBank, url: string) {
  const variants = Array.isArray(bank) ? [bank] : Object.values(bank);
  const retry = new URL(url, document.baseURI);
  retry.searchParams.set('editor-retry', String(++retryId));
  for (const files of variants) {
    for (let i = 0; i < files.length; i++) {
      if (files[i] === url) files[i] = retry.href;
    }
  }
}

export function retryEditorSoundLoads() {
  failedLoads.forEach(renew => renew());
  failedLoads.clear();
}

function sampleLoad(sound: EditorSoundDefinition, value: Record<string, unknown>, context: AudioContext): Load | undefined {
  const { samples, fonts, tables } = sound.data;
  if (samples) {
    const { url } = getSampleInfo(value, samples);
    if (value.speed !== 0 && !getLoadedBuffer(url)) {
      return { key: url, url, run: () => getSampleBuffer(value, samples), renew: () => renewSample(samples, url) };
    }
  } else if (fonts?.length) {
    const index = getSoundIndex(Number(value.n), fonts.length);
    const font = fonts[index];
    const url = `${routeSoundURL(new URL(soundfontRoot))}/${font}.js`;
    return {
      key: JSON.stringify([font, value.note, value.freq]), url,
      run: () => getFontBufferSource(font, value, context),
      // The upstream loader appends .js to the preset name. Keep the actual
      // filename before the query so a rejected preset gets a fresh cache key.
      renew: () => { if (fonts[index] === font) fonts[index] = `${font.split('.js?')[0]}.js?editor-retry=${++retryId}`; },
    };
  } else if (tables?.length) {
    const { url } = getSampleInfo(value, tables);
    return {
      key: url, url, renew: () => renewSample(tables, url),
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
  if (cached) return cached.ready ? undefined : { key: load.key, url: load.url, promise: cached.promise };
  const entry = { ready: false, promise: load.run().then(() => { entry.ready = true; }, error => {
    failedLoads.add(load.renew);
    throw error;
  }) };
  cache.set(load.key, entry);
  return { key: load.key, url: load.url, promise: entry.promise };
}
