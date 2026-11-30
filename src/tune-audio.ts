import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { prepareDrumMeasure } from './drum-measure';
import { createOutputClock } from './output-clock';
import { beatsPerMeasure } from './phrase';
import type { RhythmPitch } from './rhythm';
import { prepareTuneInstrument, tunePiano, type TuneInstrument, type TuneNotes } from './tune-instruments';
import { tuneBeatCount, tuneBeatDuration, type Tune } from './tune';
import { createTuneTrack, nextTuneBeat, nextTuneMeasure } from './tune-transport';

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
  once: boolean;
  context: AudioContext;
  start: number;
  output: GainNode;
  track: ReturnType<typeof createTuneTrack>;
  drums: ReturnType<typeof createTuneTrack>;
  scores: { beat: number; tune: Tune }[];
  notes: TuneNotes;
  instrumentSwitch?: { beat: number; notes: TuneNotes };
}

export type SoundingTuneNote = { beat: number; pitch: RhythmPitch };

export function createTuneAudio(onNote: (note?: SoundingTuneNote) => void) {
  let generation = 0;
  let frame = 0;
  let currentTune: Tune;
  let playback: TunePlayback | undefined;
  let instrument = tunePiano;
  let instrumentChange = 0;
  let selectedNotes: TuneNotes | undefined;
  let drumBuffer: AudioBuffer | undefined;

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    playback?.track.stop();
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
    selectedNotes = notes;
    scheduleMelody(playback);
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
      selectedNotes = notes;
      const score = once ? tune : currentTune;
      const buffer = renderTuneMelody(context, score, notes);
      const start = context.currentTime + 0.06;
      const output = context.createGain();
      output.connect(context.destination);
      const endBeat = once ? tuneBeatCount : undefined;
      const track = createTuneTrack(output, start, endBeat);
      const drums = createTuneTrack(output, start, endBeat);
      const scores = [{ beat: 0, tune: score }];
      playback = { once, context, start, notes, output, track, drums, scores };
      track.replace(0, buffer, tuneBeatCount);
      drums.replace(0, drumBuffer, beatsPerMeasure);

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
          while (scores[1]?.beat <= elapsedBeats) scores.shift();
          const beat = elapsedBeats % tuneBeatCount;
          const { rest, pitch } = scores[0].tune[beat];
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
    if (!playback || playback.once) return;
    const { context, start, scores } = playback;
    const beat = nextTuneMeasure(start, context);
    const superseded = scores.findIndex(score => score.beat >= beat);
    if (superseded !== -1) scores.splice(superseded);
    scores.push({ beat, tune });
    scheduleMelody(playback, beat);
  }

  function scheduleMelody(audio: TunePlayback, scoreBeat = Infinity) {
    const { context, start, track, scores } = audio;
    const earliest = nextTuneBeat(start, context);
    if (audio.instrumentSwitch && audio.instrumentSwitch.beat < earliest) {
      audio.notes = audio.instrumentSwitch.notes;
      audio.instrumentSwitch = undefined;
    }
    // A score edit can move the next onset. Recompute any switch that the audio clock can still change.
    const previousSwitch = audio.instrumentSwitch;
    audio.instrumentSwitch = undefined;
    const scoreAt = (beat: number) => {
      const next = scores.findIndex(score => score.beat > beat);
      return scores.at(next === -1 ? -1 : next - 1)!.tune;
    };
    let instrumentBeat = Infinity;
    if (selectedNotes && selectedNotes !== audio.notes) {
      const end = audio.once ? tuneBeatCount : Math.max(earliest, scores.at(-1)!.beat) + tuneBeatCount;
      for (let beat = earliest; beat < end; beat++) {
        if (scoreAt(beat)[beat % tuneBeatCount].rest) continue;
        instrumentBeat = beat;
        audio.instrumentSwitch = { beat, notes: selectedNotes };
        break;
      }
    }
    const firstChange = Math.min(scoreBeat, previousSwitch?.beat ?? Infinity, instrumentBeat);
    if (!Number.isFinite(firstChange)) return;
    const changes = new Set([firstChange]);
    for (const { beat } of scores) if (beat > firstChange) changes.add(beat);
    if (instrumentBeat > firstChange && Number.isFinite(instrumentBeat)) changes.add(instrumentBeat);
    const handoffs = [...changes].sort((a, b) => a - b);
    for (const [index, beat] of handoffs.entries()) {
      const notes = audio.instrumentSwitch && instrumentBeat <= beat ? audio.instrumentSwitch.notes : audio.notes;
      const tune = scoreAt(beat);
      const position = beat % tuneBeatCount;
      const hasTail = [...notes.values()].some(samples => samples.length > Math.round(tuneBeatDuration * context.sampleRate));
      const firstBeat = hasTail ? position : 0;
      const buffer = renderTuneMelody(context, tune, notes, firstBeat);
      track.replace(beat, buffer, tuneBeatCount);

      // A Voice Sound arriving mid-Tune must not start with reflections from notes it never played.
      const repeat = beat + tuneBeatCount - position;
      if (!audio.once && firstBeat > 0 && repeat < (handoffs[index + 1] ?? Infinity)) {
        track.replace(repeat, renderTuneMelody(context, tune, notes), tuneBeatCount);
      }
    }
  }

  function setDrumMeasure(buffer?: AudioBuffer) {
    drumBuffer = buffer;
    if (!playback) return;
    const { context, start, drums } = playback;
    drums.replace(nextTuneMeasure(start, context), buffer, beatsPerMeasure);
  }

  return { play, update, stop, selectInstrument, setDrumMeasure };
}
