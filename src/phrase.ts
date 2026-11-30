export const beatsPerMeasure = 4;
export const secondsPerBeat = 1;

const cMajorPitchNames = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'] as const;
export type CMajorPitch = typeof cMajorPitchNames[number];
export const semitonesAboveC: Record<CMajorPitch, number> = {
  C4: 0, D4: 2, E4: 4, F4: 5, G4: 7, A4: 9, B4: 11, C5: 12,
};

export const cMajorPitches = cMajorPitchNames.map(name => ({
  step: name[0], octave: Number(name[1]), name, token: name.toLowerCase(),
}));

export const phrase = cMajorPitches.map((pitch, beat) => ({
  ...pitch,
  start: beat * secondsPerBeat,
  end: (beat + 1) * secondsPerBeat,
}));

export const measures = [phrase.slice(0, beatsPerMeasure), phrase.slice(beatsPerMeasure)];
export const miniSource = '<' + measures.map(notes => '[' + notes.map(note => note.token).join(' ') + ']').join(' ') + '>';

export function changeTempo<Beat extends { start: number; end: number }>(timeline: Beat[], elapsed: number, bpm: number) {
  const boundary = timeline.findIndex(note => note.start >= elapsed);
  if (boundary < 0) return timeline;
  const start = timeline[boundary].start;
  const duration = 60 / bpm;
  return timeline.map((note, index) => index < boundary ? note : {
    ...note,
    start: start + (index - boundary) * duration,
    end: start + (index - boundary + 1) * duration,
  });
}
