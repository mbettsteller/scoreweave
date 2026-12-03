import { cMajorPitches } from './phrase';
import { middleC } from './rhythm';
import { tuneBeatCount, type Tune } from './tune';
import type { TuneInstrument } from './tune-instruments';

export type ParsedTune = { tune: Tune; sound: TuneInstrument['name'] };

const soundNames = new Map<string, TuneInstrument['name']>([
  ['piano', 'piano'], ['marimba', 'marimba'], ['my_voice', 'voice'],
]);

const generatedShape =
  /^[ \t]*\$:[ \t]*note[ \t]*\([ \t]*"<\[([a-g0-9 ~]*)\][ \t]+\[([a-g0-9 ~]*)\]>"[ \t]*\)[ \t]*\.s[ \t]*\([ \t]*"(\w+)"[ \t]*\)(?:[ \t]*\._staff\(\))?[ \t]*$/;

// Reads only the exact melody line that tuneCode writes; anything else is undefined.
export function parseTuneCode(source: string): ParsedTune | undefined {
  const line = generatedShape.exec(source);
  if (!line) return;
  const sound = soundNames.get(line[3]);
  const tokens = [line[1], line[2]].flatMap(measure => measure.split(' '));
  if (!sound || tokens.length !== tuneBeatCount) return;
  const tune: Tune[number][] = [];
  for (const token of tokens) {
    if (token === '~') {
      tune.push({ pitch: middleC, rest: true });
      continue;
    }
    const pitch = cMajorPitches.find(candidate => candidate.token === token);
    if (!pitch) return;
    tune.push({ pitch, rest: false });
  }
  return { tune, sound };
}

export type TuneLineMisfit = { line: number; text: string };

// A melody line is a `$:` line that starts with note(...). Other code is not looked at.
const melodyCandidate = /^[ \t]*\$:[ \t]*note[ \t]*\(/;

// Reads the melody out of any code: the first line that fits opens as the Tune. Candidate lines that do not fit,
// and further fitting lines (a Tune holds one melody), are reported with their line numbers.
export function readTuneLines(source: string): { parsed?: ParsedTune; misfits: TuneLineMisfit[] } {
  let parsed: ParsedTune | undefined;
  const misfits: TuneLineMisfit[] = [];
  source.split(/\r\n|\r|\n/).forEach((text, index) => {
    if (!melodyCandidate.test(text)) return;
    const read = parsed ? undefined : parseTuneCode(text);
    if (read) parsed = read;
    else misfits.push({ line: index + 1, text: text.trim() });
  });
  return { parsed, misfits };
}
