import { cMajorPitches } from './phrase';

export type RhythmPitch = (typeof cMajorPitches)[number];

export const middleC = cMajorPitches[0];

export type RhythmMeasure = readonly (RhythmPitch | undefined)[];

export const rhythmMeasure = [middleC, undefined, middleC, undefined] as const;
