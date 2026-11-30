import { drumMeasureDuration } from './drum-loop';
import { beatsPerMeasure } from './phrase';
import { middleC, type RhythmPitch } from './rhythm';

export type TuneBeat = { readonly pitch: RhythmPitch; readonly rest: boolean };
export type Tune = readonly TuneBeat[];

export const tuneBeatCount = 2 * beatsPerMeasure;
export const tuneBeatDuration = drumMeasureDuration / beatsPerMeasure;
export const tuneDuration = tuneBeatDuration * tuneBeatCount;

export function freshTune(): Tune {
  return Array.from({ length: tuneBeatCount }, () => ({ pitch: middleC, rest: false }));
}

export function tuneMeasures(tune: Tune) {
  const pitches = tune.map(beat => beat.rest ? undefined : beat.pitch);
  return [pitches.slice(0, beatsPerMeasure), pitches.slice(beatsPerMeasure)];
}
