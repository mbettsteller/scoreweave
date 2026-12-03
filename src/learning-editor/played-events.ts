import { queryLearningEvents } from '../staff-band/learning-query';
import { readPitch } from '../staff-band/reading';
import type { LearningEvaluation, LearningLine } from '../staff-band/strudel';
import { canPlayEditorSound, editorEventSound } from './sound-names';

const drumSounds = new Set(['bd', 'sd', 'hh', 'cp']);
export const lowestMelodyPitch = 48; // C3

export type PlayedEvent = {
  line: number;
  onset: number;
  duration: number;
  sound: string;
  drum: boolean;
  pitch: number | undefined;
  value: Record<string, unknown>;
};

export function playedEvents(result: LearningEvaluation): PlayedEvent[] {
  return result.patterns.flatMap(line => playedLineEvents(line, result.cps, 2)).sort((a, b) => a.onset - b.onset);
}

export function playedLineEvents({ line, pattern }: LearningLine, cps: number, cycles: number): PlayedEvent[] {
  return queryLearningEvents(pattern, 0, cycles, { cps, onsetsOnly: true }).events.flatMap(hap => {
    if (!hap.whole || !hap.hasOnset() || typeof hap.value !== 'object' || hap.value === null) return [];
    const value = hap.value as Record<string, unknown>;
    const sound = editorEventSound(value).toLowerCase();
    const audible = [value.gain, value.velocity].every(level => typeof level !== 'number' || (Number.isFinite(level) && level > 0));
    if (!canPlayEditorSound(sound) || !audible) return [];
    const onset = Number(hap.whole.begin);
    const drum = drumSounds.has(sound);
    // A sample index does not set the oscillator pitch, even when the editor
    // supplies triangle as the default sound.
    const pitch = !drum && (value.note !== undefined || value.freq !== undefined) ? readPitch(value)?.midi : undefined;
    return [{ line, onset, duration: Number(hap.whole.end) - onset, sound, drum, pitch, value }];
  }).sort((a, b) => a.onset - b.onset);
}
