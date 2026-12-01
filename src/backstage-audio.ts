import { getAudioContext } from '@strudel/webaudio';
import { getDrumRenderer, type DrumMeasureSteps } from './drum-measure';
import { renderMarimba, renderVoiceMelody, type MelodySelection, type TimedNote } from './melody-audio';
import { createOutputClock } from './output-clock';
import { beatsPerMeasure } from './phrase';
import { tuneBeatCount, tuneBeatDuration, tuneDuration, type Tune } from './tune';
import type { SoundingTuneNote } from './tune-audio';
import { createTuneMelody } from './tune-melody';
import { createTuneTrack } from './tune-transport';
import { voiceSoundDirectDuration } from './voice-sound';

const steps: DrumMeasureSteps = [
  [{ sound: 'bd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'sd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'bd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'sd' }], [], [{ sound: 'hh' }], [],
];

const noteGate = 0.38;

export function createBackstageAudio(follow: (note?: SoundingTuneNote) => void) {
  let generation = 0;
  let release: (() => void) | undefined;
  let melody: ReturnType<typeof createTuneMelody<MelodySelection>> | undefined;

  function stop() {
    generation++;
    release?.();
    release = undefined;
    melody = undefined;
    follow();
  }

  async function play(tune: Tune, selection: MelodySelection) {
    stop();
    const current = generation;
    const context = getAudioContext();
    const renderer = getDrumRenderer(context);
    await Promise.all([context.resume(), renderer.prepare(steps)]);
    if (generation !== current) return;

    const length = Math.round(tuneDuration * context.sampleRate);
    const drumMeasure = renderer.render(steps);
    const output = context.createGain();
    output.gain.value = 0.65;
    const track = createTuneMelody(output, tune, selection, {
      hasTails: ({ voice }) => voice?.effect === 'echo' || voice?.effect === 'hall',
      render: (tune, { voice }, firstBeat) => {
        const timeline: TimedNote[] = [];
        let tailEnd: number | undefined;
        for (let beat = tune.length - 1; beat >= firstBeat; beat--) {
          const { pitch, rest } = tune[beat];
          const start = beat * tuneBeatDuration;
          if (rest) tailEnd = start;
          else timeline.push({ pitch: pitch.name, start, end: start + noteGate, tailEnd });
        }
        timeline.reverse();
        return voice ? renderVoiceMelody(context, length, timeline, voice) : renderMarimba(context, length, timeline);
      },
    });
    melody = track;
    const { start } = track;
    const drums = createTuneTrack(output, start);
    drums.replace(0, drumMeasure, beatsPerMeasure);
    output.connect(context.destination);

    const outputTime = createOutputClock(context);
    let frame = requestAnimationFrame(followOutput);

    function followOutput() {
      const now = outputTime();
      if (now !== undefined && now >= start) {
        const elapsed = now - start;
        const elapsedBeats = Math.floor(elapsed / tuneBeatDuration);
        const beat = elapsedBeats % tuneBeatCount;
        const { tune, notes: { voice } } = track.at(elapsedBeats);
        const { pitch, rest } = tune[beat];
        const gate = voice
          ? voiceSoundDirectDuration(voice, context.sampleRate, pitch.name, noteGate)
          : noteGate;
        follow(!rest && elapsed - elapsedBeats * tuneBeatDuration < gate ? { beat, pitch } : undefined);
      }
      frame = requestAnimationFrame(followOutput);
    }

    release = () => {
      cancelAnimationFrame(frame);
      output.disconnect();
      track.stop();
      drums.stop();
    };
  }

  return {
    play,
    stop,
    update: (tune: Tune) => melody?.update(tune),
    select: (selection: MelodySelection) => melody?.select(selection),
  };
}
