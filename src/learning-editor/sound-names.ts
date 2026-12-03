export const editorSampleNames = ['bd', 'sd', 'hh', 'cp', 'marimba', 'piano'] as const;
export const editorSynthNames = ['triangle', 'sine', 'square', 'sawtooth'] as const;
export const offeredEditorSounds = [...editorSampleNames, ...editorSynthNames];
export const editorSoundAliases = new Map([
  ['saw', 'sawtooth'],
  ['bass', 'triangle'],
]);
export const editorSoundNames: readonly string[] = [...offeredEditorSounds, ...editorSoundAliases.keys()];

export function canPlayEditorSound(sound: string) {
  return editorSoundNames.includes(sound.toLowerCase());
}

export function editorEventSound(value: Record<string, unknown>) {
  const sound = typeof value.s === 'string' ? value.s : 'triangle';
  return typeof value.bank === 'string' ? `${value.bank}_${sound}` : sound;
}
