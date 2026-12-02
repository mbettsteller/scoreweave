import { readPitch } from '../staff-band/reading';
import type { LearningEvaluation } from '../staff-band/strudel';
import { canPlayEditorSound } from './sounds';

const drumSounds = new Set(['bd', 'sd', 'hh', 'cp']);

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
  return result.patterns.flatMap(({ line, pattern }) => pattern.queryArc(0, 2, { _cps: result.cps }).flatMap(hap => {
    if (!hap.whole || !hap.hasOnset() || typeof hap.value !== 'object' || hap.value === null) return [];
    const value = hap.value as Record<string, unknown>;
    const name = typeof value.s === 'string' ? value.s : 'triangle';
    const sound = (typeof value.bank === 'string' ? `${value.bank}_${name}` : name).toLowerCase();
    if (!canPlayEditorSound(sound) || (typeof value.gain === 'number' && value.gain <= 0)) return [];
    const onset = Number(hap.whole.begin);
    const drum = drumSounds.has(sound);
    const pitch = drum ? undefined : readPitch(value)?.midi;
    return [{ line, onset, duration: Number(hap.whole.end) - onset, sound, drum, pitch, value }];
  }).sort((a, b) => a.onset - b.onset));
}
