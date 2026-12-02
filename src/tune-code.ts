import { drumLoopCode, type DrumLoop } from './drum-loop';
import { tuneMeasures, type Tune } from './tune';
import type { TuneInstrument } from './tune-instruments';

export function tuneCode(tune: Tune, instrument: TuneInstrument, drums?: DrumLoop) {
  const measures = tuneMeasures(tune)
    .map(measure => `[${measure.map(pitch => pitch?.token ?? '~').join(' ')}]`)
    .join(' ');
  const sound = instrument.name === 'voice' ? 'my_voice' : instrument.name;
  const melody = `$: note("<${measures}>").s("${sound}")._staff()`;
  const source = drums ? `${melody}\n${drumLoopCode(drums)}` : melody;
  return { melody, source, sound };
}
