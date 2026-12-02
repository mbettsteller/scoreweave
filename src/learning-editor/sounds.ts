import {
  getSampleBuffer, getSound, loadWorklets, onTriggerSample, registerSound, registerSynthSounds,
  type SampleBank, type SoundHandle, type SoundTrigger,
} from '@strudel/webaudio';
import { editorSampleBanks } from './sound-banks';

const drumNames = new Set(['bd', 'sd', 'hh', 'cp']);
const editorSynthNames = ['triangle', 'sine', 'square', 'sawtooth'] as const;
export const offeredEditorSounds = [...Object.keys(editorSampleBanks), ...editorSynthNames];
export const editorSoundNames: readonly string[] = [...offeredEditorSounds, 'saw'];

let ready: Promise<void> | undefined;
let sampleRetry = 0;

export function prepareEditorSounds() {
  return ready ??= initialize().catch(error => {
    ready = undefined;
    throw error;
  });
}

async function initialize() {
  registerSynthSounds();
  for (const sound of editorSynthNames) {
    registerSound(editorSoundOutputName(sound)!, scopedTrigger(getSound(sound)!.onTrigger));
  }
  const banks = Object.entries(editorSampleBanks);
  for (const [sound, bank] of banks) {
    registerSound(editorSoundOutputName(sound)!, scopedTrigger((time, value, ended) => {
      // The VCSL Marimba roots used by Strudel are recorded an octave above
      // their labels. Play the written pitch and let later notes lead the phrase.
      return onTriggerSample(time, sound === 'marimba'
        ? { ...value, speed: Number(value.speed ?? 1) / 2, clip: value.clip ?? 1 }
        : value, ended, bank);
    }), { type: 'sample', samples: bank });
  }
  const loaded = await Promise.allSettled([loadWorklets(), ...banks.flatMap(([sound, bank]) => primeBank(sound, bank))]);
  const failure = loaded.find(result => result.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
}

function primeBank(sound: string, bank: SampleBank) {
  const pitched = Array.isArray(bank) ? [[undefined, bank] as const] : Object.entries(bank);
  return pitched.flatMap(([note, variants]) => variants.map(async (url, n) => {
    try {
      await getSampleBuffer({ s: sound, note, n }, bank);
    } catch (error) {
      // SuperDough caches rejected fetches by URL as well as decoded buffers.
      const retryURL = new URL(url, document.baseURI);
      retryURL.searchParams.set('editor-retry', String(++sampleRetry));
      variants[n] = retryURL.href;
      throw error;
    }
  }));
}

export function canPlayEditorSound(sound: string) {
  return editorSoundNames.includes(sound.toLowerCase());
}

export function editorSoundExample(sound: string) {
  const name = sound.toLowerCase();
  if (!canPlayEditorSound(name)) return undefined;
  if (drumNames.has(name)) return `setcpm(72); s("${name} ~ ${name} ~")`;
  const notes = name === 'triangle' ? 'c2 g2 a2 g2' : 'c4 e4 g4 c5';
  return `setcpm(72); note("${notes}").s("${name}")`;
}

export function editorSoundOutputName(sound: string) {
  const name = sound.toLowerCase();
  if (!canPlayEditorSound(name)) return undefined;
  return `scoreweave_editor_${name === 'saw' ? 'sawtooth' : name}`;
}

type VoiceScope = { context: AudioContext; active: boolean; handles: Set<SoundHandle> };
const eventScopes = new WeakMap<Record<string, unknown>, VoiceScope>();

function stopVoice(handle: SoundHandle, context: AudioContext) {
  try {
    handle.stop(context.currentTime);
  } catch {
    // A voice can finish naturally while its end callback is pending.
  }
}

function scopedTrigger(trigger: SoundTrigger): SoundTrigger {
  return async (time, value, ended, cps) => {
    const scope = eventScopes.get(value);
    if (!scope?.active) return;
    let handle: SoundHandle | undefined;
    let finished = false;
    handle = await trigger(time, value, () => {
      finished = true;
      if (handle) scope.handles.delete(handle);
      ended();
    }, cps);
    if (!handle || finished) return;
    if (!scope.active || time < scope.context.currentTime) {
      stopVoice(handle, scope.context);
      return;
    }
    scope.handles.add(handle);
    return handle;
  };
}

export function createEditorVoiceScope(context: AudioContext) {
  const scope: VoiceScope = { context, active: true, handles: new Set() };
  return {
    track(value: Record<string, unknown>) {
      eventScopes.set(value, scope);
      return value;
    },
    stop() {
      scope.active = false;
      scope.handles.forEach(handle => stopVoice(handle, context));
      scope.handles.clear();
    },
  };
}

export function editorImpulseResponse(sound: unknown) {
  if (typeof sound !== 'string' || !Object.hasOwn(editorSampleBanks, sound.toLowerCase())) return undefined;
  return editorSoundOutputName(sound);
}
