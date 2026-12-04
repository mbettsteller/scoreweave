import { voiceCodeNames } from '../voice-pictures';

/** Every name a Voice Sound can play by in code; none of them plays outside ScoreWeave. */
export const voiceSoundNames: readonly string[] = ['my_voice', ...voiceCodeNames];

// App-generated Strudel code uses fixed note and sound tokens inside strings.
export function portableStrudelCode(source: string) {
  return source
    .replaceAll('.s("my_voice")', '.s("piano")')
    .replace(/\.(_?)staff(?=\s*\()/g, '.$1pianoroll');
}
