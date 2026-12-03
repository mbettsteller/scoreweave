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
