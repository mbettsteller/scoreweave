import { getSound, registerSynthSounds, registerZZFXSounds, soundAlias, soundMap } from '@strudel/webaudio';
import { registerSoundfonts } from '@strudel/soundfonts';

export const editorSampleNames = ['bd', 'sd', 'hh', 'cp', 'marimba', 'piano'] as const;
const editorSynthNames = ['triangle', 'sine', 'square', 'sawtooth'] as const;
export const offeredEditorSounds = [...editorSampleNames, ...editorSynthNames];
export const editorSoundNames: readonly string[] = [...offeredEditorSounds, 'saw', 'bass'];

registerSynthSounds();
registerZZFXSounds();
registerSoundfonts();
soundAlias('triangle', 'bass');

const teachingSounds = new Set<string>(editorSampleNames);
const drumNames = new Set([
  'bd', 'sd', 'hh', 'oh', 'ch', 'cp', 'rim', 'rs', 'lt', 'mt', 'ht', 'tom', 'cym', 'cy', 'cr', 'rd',
  'sbd', 'ssd', 'kick', 'snare', 'hihat', 'rimshot', 'clap', 'cymbal',
]);
export const bundledSoundName = (sound: string) => `scoreweave_editor_${sound}`;

export function registeredEditorSoundNames() {
  return [...new Set([...editorSoundNames, ...Object.keys(soundMap.get()).filter(name => !name.startsWith('scoreweave_'))])];
}

export function canPlayEditorSound(sound: string) {
  const name = sound.toLowerCase();
  return teachingSounds.has(name) || !!getSound(name);
}

export function canPlayEditorSoundOffline(sound: string) {
  const name = sound.toLowerCase();
  return teachingSounds.has(name) || soundMap.get()[name]?.data?.type === 'synth';
}

export function editorEventSound(value: Record<string, unknown>) {
  const sound = typeof value.s === 'string' ? value.s : 'triangle';
  return typeof value.bank === 'string' ? `${value.bank}_${sound}` : sound;
}

export function editorDrumName(sound: string) {
  const name = sound.toLowerCase().split('_').at(-1)!;
  if (drumNames.has(name)) return name;
}
