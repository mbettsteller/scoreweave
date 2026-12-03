import { getAudioContext } from '@strudel/webaudio';
import { getDrumRenderer, type DrumMeasureSteps } from './drum-measure';
import { renderMarimba, renderVoiceMelody, type TimedNote } from './melody-audio';
import { createOutputClock } from './output-clock';
import { beatsPerMeasure } from './phrase';
import { tuneBeatCount, tuneBeatDuration, tuneDuration, type Tune } from './tune';
import type { SoundingTuneNote } from './tune-audio';
import { createTuneMelody } from './tune-melody';
import { createTuneTrack, earliestTuneStart, nextTuneMeasure } from './tune-transport';
import { voiceSoundDirectDuration, type VoiceSound } from './voice-sound';

const steps: DrumMeasureSteps = [
  [{ sound: 'bd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'sd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'bd' }], [], [{ sound: 'hh' }], [],
  [{ sound: 'sd' }], [], [{ sound: 'hh' }], [],
];

const noteGate = 0.38;

type DrumChoice = 'opening' | AudioBuffer | undefined;

export type BackstageInstrument = { instrument: 'marimba' } | { instrument: 'voice'; voice: VoiceSound };

type BackstageStart = {
  scheduleStart: (earliestTime: number) => number | undefined;
  onStart: () => void;
};

export function createBackstageAudio(follow: (note?: SoundingTuneNote) => void) {
  let generation = 0;
  let release: (() => void) | undefined;
  let melody: ReturnType<typeof createTuneMelody<BackstageInstrument>> | undefined;
  let drumChoice: DrumChoice = 'opening';
  let openingMeasure: AudioBuffer | undefined;
  let replaceDrums: ((measure?: AudioBuffer) => void) | undefined;

  function stop() {
    generation++;
    release?.();
    release = undefined;
    melody = undefined;
    replaceDrums = undefined;
    follow();
  }

  async function prepareOpeningDrums(context = getAudioContext()) {
    if (openingMeasure) return openingMeasure;
    const renderer = getDrumRenderer(context);
    await renderer.prepare(steps);
    return openingMeasure ??= renderer.render(steps);
  }

  async function selectDrums(choice: DrumChoice) {
    drumChoice = choice;
    const replace = replaceDrums;
    if (!replace) return;
    const measure = choice === 'opening' ? openingMeasure ?? await prepareOpeningDrums(getAudioContext()) : choice;
    if (replace === replaceDrums && choice === drumChoice) replace(measure);
  }

  async function play(tune: Tune, selection: BackstageInstrument, timing?: BackstageStart) {
    stop();
    const current = generation;
    const context = getAudioContext();
    const resume = context.resume();
    let choice: DrumChoice;
    let drumMeasure: AudioBuffer | undefined;
    do {
      choice = drumChoice;
      [, drumMeasure] = await Promise.all([
        resume,
        choice === 'opening' ? prepareOpeningDrums(context) : choice,
      ]);
      if (generation !== current) return;
    } while (choice !== drumChoice);

    const length = Math.round(tuneDuration * context.sampleRate);
    const output = context.createGain();
    output.gain.value = 0.65;
    const renderer = {
      hasTails: (notes: BackstageInstrument) =>
        notes.instrument === 'voice' && (notes.voice.effect === 'echo' || notes.voice.effect === 'hall'),
      render: (tune: Tune, notes: BackstageInstrument, firstBeat: number) => {
        const timeline: TimedNote[] = [];
        let tailEnd: number | undefined;
        for (let beat = tune.length - 1; beat >= firstBeat; beat--) {
          const { pitch, rest } = tune[beat];
          const start = beat * tuneBeatDuration;
          if (rest) tailEnd = start;
          else timeline.push({ pitch: pitch.name, start, end: start + noteGate, tailEnd });
        }
        timeline.reverse();
        return notes.instrument === 'voice'
          ? renderVoiceMelody(context, length, timeline, notes.voice)
          : renderMarimba(context, length, timeline);
      },
    };
    const buffer = renderer.render(tune, selection, 0);
    // Both buffers must be ready before committing to a render-safe shared boundary.
    const startTime = timing?.scheduleStart(earliestTuneStart(context));
    if (timing && startTime === undefined) return;
    const track = createTuneMelody(output, tune, selection, renderer, false, { buffer, start: startTime });
    melody = track;
    const { start } = track;
    const drums = createTuneTrack(output, start);
    drums.replace(0, drumMeasure, beatsPerMeasure);
    replaceDrums = measure => drums.replace(nextTuneMeasure(start, context), measure, beatsPerMeasure);
    output.connect(context.destination);

    const outputTime = createOutputClock(context);
    let announceStart = timing?.onStart;
    let frame = requestAnimationFrame(followOutput);

    function followOutput() {
      const now = outputTime();
      if (now !== undefined && now >= start) {
        announceStart?.();
        announceStart = undefined;
        const elapsed = now - start;
        const elapsedBeats = Math.floor(elapsed / tuneBeatDuration);
        const beat = elapsedBeats % tuneBeatCount;
        const { tune, notes } = track.at(elapsedBeats);
        const { pitch, rest } = tune[beat];
        const gate = notes.instrument === 'voice'
          ? voiceSoundDirectDuration(notes.voice, context.sampleRate, pitch.name, noteGate)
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
    select: (selection: BackstageInstrument) => melody?.select(selection),
    selectDrums,
    prepareOpeningDrums,
  };
}
