import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { getDrumRenderer, prepareDrumMeasure } from './drum-measure';
import { createOutputClock } from './output-clock';
import { loadPianoSample, pianoRelease } from './piano';
import { beatsPerMeasure, cMajorPitches } from './phrase';
import { tuneBeatCount, tuneBeatDuration, type Tune } from './tune';
import { createTuneTrack, nextTuneMeasure } from './tune-transport';

export type TuneNotes = ReadonlyMap<string, Float32Array>;

let pianoNotes: Promise<TuneNotes> | undefined;

export function prepareTunePiano(context: AudioContext): Promise<TuneNotes> {
  pianoNotes ??= Promise.all(cMajorPitches.map(async ({ token }) => {
    const { buffer, playbackRate } = await loadPianoSample({ note: token });
    const source = buffer.getChannelData(0);
    const frames = new Float32Array(Math.round(tuneBeatDuration * context.sampleRate));
    const step = playbackRate * buffer.sampleRate / context.sampleRate;
    const fade = pianoRelease * context.sampleRate;
    for (let frame = 0; frame < frames.length; frame++) {
      const position = frame * step;
      const before = Math.floor(position);
      if (before >= source.length) break;
      const fraction = position - before;
      const sample = source[before] * (1 - fraction) + (source[before + 1] ?? 0) * fraction;
      frames[frame] = sample * Math.min(1, (frames.length - 1 - frame) / fade);
    }
    return [token, frames] as const;
  })).then(entries => new Map(entries)).catch(error => {
    pianoNotes = undefined;
    throw error;
  });
  return pianoNotes;
}

export function renderTuneMelody(context: BaseAudioContext, tune: Tune, notes: TuneNotes, fromBeat = 0) {
  const framesPerBeat = tuneBeatDuration * context.sampleRate;
  const buffer = context.createBuffer(1, Math.round((tuneBeatCount - fromBeat) * framesPerBeat), context.sampleRate);
  const output = buffer.getChannelData(0);
  for (let beat = fromBeat; beat < tuneBeatCount; beat++) {
    const { pitch, rest } = tune[beat];
    if (rest) continue;
    const samples = notes.get(pitch.token)!;
    const start = Math.round((beat - fromBeat) * framesPerBeat);
    const length = Math.min(samples.length, output.length - start);
    for (let frame = 0; frame < length; frame++) output[start + frame] += samples[frame];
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
  notes: TuneNotes;
  output: GainNode;
  track: ReturnType<typeof createTuneTrack>;
  drums: ReturnType<typeof createTuneTrack>;
  scores: { beat: number; tune: Tune }[];
}

export function createTuneAudio(onBeat: (beat?: number) => void) {
  let generation = 0;
  let frame = 0;
  let currentTune: Tune;
  let playback: TunePlayback | undefined;
  let drumLoop: DrumLoop | undefined;
  let drumRequest = 0;

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    playback?.track.stop();
    playback?.drums.stop();
    playback?.output.disconnect();
    playback = undefined;
    onBeat();
  }

  async function play(tune: Tune, { once = false, onComplete }: TunePlayOptions = {}) {
    stop();
    currentTune = tune;
    const current = generation;
    const context = getAudioContext();
    try {
      const [notes] = await Promise.all([
        prepareTunePiano(context),
        context.state === 'running' ? undefined : context.resume(),
      ]);
      if (current !== generation) return;

      let drumBuffer: AudioBuffer | undefined;
      while (drumLoop) {
        const requested = drumRequest;
        try {
          drumBuffer = await prepareDrumMeasure(context, drumLoop);
        } catch (error) {
          if (requested === drumRequest) throw error;
        }
        if (current !== generation) return;
        if (requested === drumRequest) break;
        drumBuffer = undefined;
      }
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
          onBeat(scores[0].tune[beat].rest ? undefined : beat);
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
    const { context, start, notes, track, scores } = playback;
    const buffer = renderTuneMelody(context, tune, notes);
    const beat = nextTuneMeasure(start, context);
    track.replace(beat, buffer, tuneBeatCount);
    const superseded = scores.findIndex(score => score.beat >= beat);
    if (superseded !== -1) scores.splice(superseded);
    scores.push({ beat, tune });
  }

  async function setDrumLoop(loop?: DrumLoop) {
    drumLoop = loop;
    const requested = ++drumRequest;
    const current = playback;
    if (!current) return;
    const { context, start, drums } = current;
    try {
      const buffer = loop ? await prepareDrumMeasure(context, loop) : undefined;
      if (current !== playback || requested !== drumRequest) return;
      drums.replace(nextTuneMeasure(start, context), buffer, beatsPerMeasure);
    } catch (error) {
      if (current === playback && requested === drumRequest) throw error;
    }
  }

  function prepareDrums() {
    return getDrumRenderer(getAudioContext()).prefetch();
  }

  return { play, update, stop, setDrumLoop, prepareDrums };
}
