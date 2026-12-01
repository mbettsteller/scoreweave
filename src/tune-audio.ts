import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { prepareDrumMeasure } from './drum-measure';
import { createOutputClock } from './output-clock';
import { beatsPerMeasure } from './phrase';
import type { RhythmPitch } from './rhythm';
import { prepareTuneInstrument, tunePiano, type TuneInstrument, type TuneNotes } from './tune-instruments';
import { createTuneMelody } from './tune-melody';
import { tuneBeatCount, tuneBeatDuration, type Tune } from './tune';
import { createTuneTrack, nextTuneMeasure } from './tune-transport';

const melodyPeakLimit = 0.65;
// Leave headroom even when the two tracks peak at the same time.
const drumPeakLimit = 0.95 - melodyPeakLimit;

export function prepareTuneDrumMeasure(context: AudioContext, loop: DrumLoop) {
  return prepareDrumMeasure(context, loop, drumPeakLimit);
}

export function renderTuneMelody(context: BaseAudioContext, tune: Tune, notes: TuneNotes, fromBeat = 0) {
  const framesPerBeat = tuneBeatDuration * context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(tuneBeatCount * framesPerBeat), context.sampleRate);
  const output = buffer.getChannelData(0);
  const releaseFrames = Math.round(0.012 * context.sampleRate);
  let silence = output.length;
  for (let beat = tuneBeatCount - 1; beat >= fromBeat; beat--) {
    const { pitch, rest } = tune[beat];
    const start = Math.round(beat * framesPerBeat);
    if (rest) {
      silence = start;
      continue;
    }
    const samples = notes.get(pitch.token)!;
    const length = Math.min(samples.length, silence - start);
    const fadeFrom = samples.length > length ? Math.max(0, length - releaseFrames) : length;
    for (let frame = 0; frame < fadeFrom; frame++) output[start + frame] += samples[frame];
    for (let frame = fadeFrom; frame < length; frame++) {
      output[start + frame] += samples[frame] * (length - 1 - frame) / (length - fadeFrom);
    }
  }
  // Reflections from consecutive Voice Sound notes can overlap.
  let peak = 0;
  for (const sample of output) peak = Math.max(peak, Math.abs(sample));
  if (peak > melodyPeakLimit) {
    const gain = melodyPeakLimit / peak;
    for (let frame = 0; frame < output.length; frame++) output[frame] *= gain;
  }
  return buffer;
}

interface TunePlayOptions {
  once?: boolean;
  onComplete?: () => void;
}

interface TunePlayback {
  context: AudioContext;
  start: number;
  output: GainNode;
  melody: ReturnType<typeof createTuneMelody<TuneNotes>>;
  drums: ReturnType<typeof createTuneTrack>;
}

export type SoundingTuneNote = { beat: number; pitch: RhythmPitch };

export function createTuneAudio(onNote: (note?: SoundingTuneNote) => void) {
  let generation = 0;
  let frame = 0;
  let currentTune: Tune;
  let playback: TunePlayback | undefined;
  let instrument = tunePiano;
  let instrumentChange = 0;
  let drumBuffer: AudioBuffer | undefined;

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    playback?.melody.stop();
    playback?.drums.stop();
    playback?.output.disconnect();
    playback = undefined;
    onNote();
  }

  async function selectInstrument(selection: TuneInstrument) {
    instrument = selection;
    const request = ++instrumentChange;
    const current = generation;
    if (!playback) return;
    let notes: TuneNotes;
    try {
      notes = await prepareTuneInstrument(playback.context, selection);
    } catch (error) {
      if (current !== generation || request !== instrumentChange) return;
      throw error;
    }
    if (current !== generation || request !== instrumentChange || !playback) return;
    playback.melody.select(notes);
  }

  async function play(tune: Tune, { once = false, onComplete }: TunePlayOptions = {}) {
    stop();
    currentTune = tune;
    const current = generation;
    const context = getAudioContext();
    try {
      const resume = context.state === 'running' ? undefined : context.resume();
      let notes: TuneNotes;
      while (true) {
        const instrumentRevision = instrumentChange;
        try {
          [notes] = await Promise.all([
            prepareTuneInstrument(context, instrument),
            resume,
          ]);
        } catch (error) {
          if (current !== generation) return;
          if (instrumentRevision !== instrumentChange) continue;
          throw error;
        }
        if (current !== generation) return;
        if (instrumentRevision === instrumentChange) break;
      }
      const score = once ? tune : currentTune;
      const output = context.createGain();
      const endBeat = once ? tuneBeatCount : undefined;
      const melody = createTuneMelody(output, score, notes, {
        hasTails: notes => [...notes.values()].some(samples => samples.length > Math.round(tuneBeatDuration * context.sampleRate)),
        render: (tune, notes, beat) => renderTuneMelody(context, tune, notes, beat),
      }, once);
      const { start } = melody;
      const drums = createTuneTrack(output, start, endBeat);
      playback = { context, start, output, melody, drums };
      drums.replace(0, drumBuffer, beatsPerMeasure);
      output.connect(context.destination);

      const outputTime = createOutputClock(context);
      function followOutput() {
        const now = outputTime();
        if (now !== undefined && now >= start) {
          const elapsedBeats = Math.floor((now - start) / tuneBeatDuration);
          if (once && elapsedBeats >= tuneBeatCount) {
            stop();
            onComplete?.();
            return;
          }
          const beat = elapsedBeats % tuneBeatCount;
          const { rest, pitch } = melody.at(elapsedBeats).tune[beat];
          onNote(rest ? undefined : { beat, pitch });
        }
        frame = requestAnimationFrame(followOutput);
      }
      frame = requestAnimationFrame(followOutput);
    } catch (error) {
      if (current !== generation) return;
      stop();
      throw error;
    }
  }

  function update(tune: Tune) {
    currentTune = tune;
    playback?.melody.update(tune);
  }

  function setDrumMeasure(buffer?: AudioBuffer) {
    drumBuffer = buffer;
    if (!playback) return;
    const { context, start, drums } = playback;
    drums.replace(nextTuneMeasure(start, context), buffer, beatsPerMeasure);
  }

  return { play, update, stop, selectInstrument, setDrumMeasure };
}
