export const beatsPerMeasure = 4;
export const secondsPerBeat = 1;

export const phrase = Array.from('CDEFGABC', (step, beat) => {
  const octave = beat === 7 ? 5 : 4;
  const name = step + octave;
  return {
    step, octave, name, token: name.toLowerCase(),
    start: beat * secondsPerBeat, end: (beat + 1) * secondsPerBeat,
  };
});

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
