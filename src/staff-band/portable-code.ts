import { voiceCodeNames } from '../voice-pictures';

/** Every name a Voice Sound can play by in code; none of them plays outside ScoreWeave. */
export const voiceSoundNames: readonly string[] = ['my_voice', ...voiceCodeNames];

// App-generated Strudel code uses fixed note and sound tokens inside strings.
// `voiceNames` lists the Voice Sound names that exist only in ScoreWeave; each becomes stock piano.
const defaultVoiceNames: readonly string[] = ['my_voice'];

export function swapVoicesForPiano(source: string, voiceNames: readonly string[]) {
  if (voiceNames.length === 0) return source;
  const names = voiceNames.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const voice = new RegExp(`\\b(?:${names})\\b`, 'g');
  return source.replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, literal => literal.replace(voice, 'piano'));
}

export function portableStrudelCode(source: string, voiceNames: readonly string[] = defaultVoiceNames) {
  return swapVoicesForPiano(source, voiceNames).replace(/\.(_?)staff(?=\s*\()/g, '.$1pianoroll');
}

/** True when the code names one of the voices, so that the portable copy sounds different. */
export function usesVoiceName(source: string, voiceNames: readonly string[] = defaultVoiceNames) {
  return swapVoicesForPiano(source, voiceNames) !== source;
}
