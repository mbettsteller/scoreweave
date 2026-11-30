import { getAudioContext } from '@strudel/webaudio';
import { drumMeasureDuration, drumSteps, type DrumLoop } from './drum-loop';
import { createDrumMeasureSource, getDrumRenderer } from './drum-measure';
import { demoSecondsPerBeat, type DemoPitch } from './instrument-demo-score';
import { createMelodyBuffers, startMelody, type MelodyEvent, type MelodySelection } from './melody-audio';

export const backstageMeasures: readonly (readonly DemoPitch[])[] = [
  ['C4', 'E4', 'G4', 'A4'],
  ['G4', 'F4', 'D4', 'C4'],
];

const backstageLoop: DrumLoop = [
  { on: true, slots: [{ sound: 'bd', count: 2 }] },
  { on: true, slots: [{ sound: '~' }, { sound: 'sd' }, { sound: '~' }, { sound: 'sd' }] },
];
// The opening places the hi-hat halfway between each pair of quarter-note beats.
const steps = drumSteps(backstageLoop).map((hits, step) => step % 4 === 2
  ? [...hits, { sound: 'hh' as const, line: 2, slot: 0 }]
  : hits);

const tuneDuration = backstageMeasures.length * drumMeasureDuration;
const timeline = backstageMeasures.flat().map((pitch, beat) => {
  const start = beat * demoSecondsPerBeat;
  return { pitch, start, end: start + 0.38 };
});

export function createBackstageAudio(
  follow: (event?: MelodyEvent) => void,
) {
  let generation = 0;
  let melody: ReturnType<typeof createMelodyBuffers> | undefined;
  let release: (() => void) | undefined;
  let selectMelody: ReturnType<typeof startMelody>['select'] | undefined;

  function stop() {
    generation++;
    release?.();
    release = undefined;
    selectMelody = undefined;
    follow();
  }

  async function play(selection: MelodySelection) {
    stop();
    const current = generation;
    const context = getAudioContext();
    const renderer = getDrumRenderer(context);
    await Promise.all([context.resume(), renderer.prepare(steps)]);
    if (generation !== current) return;

    melody ??= createMelodyBuffers(context, Math.round(tuneDuration * context.sampleRate), timeline);
    melody.buffer(selection);
    melody.buffer({ instrument: 'marimba' });
    const drums = createDrumMeasureSource(context, renderer.render(steps));
    const output = context.createGain();
    output.gain.value = 0.65;
    drums.connect(output);
    const start = context.currentTime + 0.06;
    const player = startMelody(context, output, melody, start, tuneDuration, selection, follow);
    selectMelody = player.select;
    drums.start(start);
    output.connect(context.destination);
    release = () => {
      output.disconnect();
      player.stop();
      drums.stop();
      drums.disconnect();
    };
  }

  return { play, stop, select: (selection: MelodySelection) => selectMelody?.(selection) };
}
