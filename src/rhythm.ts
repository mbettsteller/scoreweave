export const middleC = { step: 'C', octave: 4, token: 'c4' };

export type RhythmMeasure = readonly (typeof middleC | undefined)[];

export const rhythmMeasure = [middleC, undefined, middleC, undefined] as const;
