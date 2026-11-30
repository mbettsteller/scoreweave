import { writeMarimbaNote } from './marimba';
import { demoMelody, demoSecondsPerBeat, type DemoPitch } from './instrument-demo-score';
import { createOutputClock } from './output-clock';
import { renderVoiceSound, voiceSoundDirectDuration, type VoiceSound } from './voice-sound';
import pianoUrl from './assets/demo-piano.wav?url';

const sketchSampleRate = 22_050;
export type DemoInstrument = 'piano' | 'marimba' | 'voice';
export type MelodySelection = { instrument: DemoInstrument; voice?: VoiceSound };
export type MelodyEvent = { index: number; instrument: DemoInstrument };
type MelodyFollowing = {
  follow?: (event?: MelodyEvent) => void;
  followRenderedVoice?: boolean;
};

// The listening sketch rounds its cut points to an even frame on a tie.
function clipTime(beats: number) {
  const frame = beats * demoSecondsPerBeat * sketchSampleRate;
  return (frame % 2 === 0.5 ? Math.floor(frame) : Math.round(frame)) / sketchSampleRate;
}

type TimedNote = { pitch: DemoPitch; start: number; end: number };

export const melodyTimeline = demoMelody.map(({ pitch, beat, gate }) => {
  const start = clipTime(beat);
  return { pitch, start, end: start + clipTime(gate) };
});

export async function loadClip(context: BaseAudioContext, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Instrument demo audio request failed (${response.status})`);
  return context.decodeAudioData(await response.arrayBuffer());
}

type MelodyBuffers = ReturnType<typeof createMelodyBuffers>;

export function createMelodyBuffers(
  context: BaseAudioContext,
  length: number,
  timeline: readonly TimedNote[],
  piano?: AudioBuffer,
) {
  let marimba: AudioBuffer | undefined;
  const voices = new WeakMap<VoiceSound, AudioBuffer>();

  return {
    length,
    timeline,
    piano,
    buffer({ instrument, voice }: MelodySelection) {
      if (instrument === 'piano') return piano;
      if (instrument === 'marimba') return marimba ??= renderMarimba(context, length, timeline);
      if (!voice) return;
      let buffer = voices.get(voice);
      if (!buffer) {
        buffer = renderVoiceMelody(context, length, timeline, voice);
        voices.set(voice, buffer);
      }
      return buffer;
    },
  };
}

const loads = new WeakMap<BaseAudioContext, Promise<MelodyBuffers>>();

export function loadMelody(context: BaseAudioContext) {
  let loading = loads.get(context);
  if (!loading) {
    loading = loadClip(context, pianoUrl).then(piano =>
      createMelodyBuffers(context, piano.length, melodyTimeline, piano),
    ).catch(error => {
      loads.delete(context);
      throw error;
    });
    loads.set(context, loading);
  }
  return loading;
}

export function startMelody(
  context: AudioContext,
  destination: AudioNode,
  buffers: MelodyBuffers,
  start: number,
  loopDuration: number,
  initial: MelodySelection,
  { follow, followRenderedVoice = false }: MelodyFollowing = {},
) {
  let selection = initial;
  const malletLoop = buffers.buffer({ instrument: 'marimba' })!;
  const initialVoiceLoop = initial.instrument === 'voice' ? buffers.buffer(initial) : undefined;
  const { length, timeline } = buffers;
  const rate = length / context.sampleRate / loopDuration;
  const levels = {
    piano: context.createGain(),
    marimba: context.createGain(),
    voice: context.createGain(),
  };
  function followSelection({ instrument, voice }: MelodySelection) {
    const notes = followRenderedVoice && instrument === 'voice' && voice
      ? timeline.map(({ pitch, start, end }) => {
        const onset = Math.round(start * context.sampleRate) / context.sampleRate;
        const duration = voiceSoundDirectDuration(voice, context.sampleRate, pitch, end - start);
        return { pitch, start: onset, end: onset + duration };
      })
      : timeline;
    return { instrument, notes };
  }
  let sounding = followSelection(initial);

  function setMelodyLevels(at: number) {
    for (const [name, level] of Object.entries(levels)) {
      level.gain.setValueAtTime(Number(selection.instrument === name), at);
    }
  }

  function startSource(buffer: AudioBuffer, destination: AudioNode, at = start, offset = 0, repeats = true) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = repeats;
    source.playbackRate.value = rate;
    source.connect(destination);
    source.start(at, offset);
    return source;
  }

  setMelodyLevels(start);
  for (const level of Object.values(levels)) level.connect(destination);
  const sources = [startSource(malletLoop, levels.marimba)];
  if (buffers.piano) sources.push(startSource(buffers.piano, levels.piano));
  const voiceSources = new Set<AudioBufferSourceNode>();
  function startVoice(buffer: AudioBuffer, at = start, offset = 0, repeats = true) {
    const source = startSource(buffer, levels.voice, at, offset, repeats);
    voiceSources.add(source);
    source.addEventListener('ended', () => {
      source.disconnect();
      voiceSources.delete(source);
    }, { once: true });
    return source;
  }
  let scheduledVoice = selection.instrument === 'voice' ? selection.voice : undefined;
  let scheduledVoiceSources = initialVoiceLoop ? [startVoice(initialVoiceLoop)] : [];

  function nextOnset(rendered: number) {
    const cycle = Math.max(0, Math.floor((rendered - start) / loopDuration));
    const cycleStart = start + cycle * loopDuration;
    const index = timeline.findIndex(note => cycleStart + note.start / rate > rendered);
    const cycleEnd = cycleStart + loopDuration;
    return index < 0
      ? { at: cycleEnd, offset: 0, index: 0, cycleEnd }
      : { at: cycleStart + timeline[index].start / rate, offset: timeline[index].start, index, cycleEnd };
  }

  const pending: (ReturnType<typeof followSelection> & { at: number })[] = [];
  function select(next: MelodySelection) {
    selection = next;
    const nextVoice = selection.instrument === 'voice' ? selection.voice : undefined;
    const replacingVoice = nextVoice !== scheduledVoice;
    const nextVoiceLoop = replacingVoice && nextVoice ? buffers.buffer(next) : undefined;
    let onset = nextOnset(context.currentTime);
    let firstPass: AudioBuffer | undefined;
    if (replacingVoice && (nextVoice?.effect === 'echo' || nextVoice?.effect === 'hall')) {
      // The first pass omits echoes of notes that this Voice Sound never played.
      while (onset.index > 0) {
        firstPass = renderVoiceMelody(context, length, timeline, nextVoice, onset.index);
        if (context.currentTime < onset.at) break;
        firstPass = undefined;
        onset = nextOnset(context.currentTime);
      }
    }
    const { at, offset, cycleEnd } = onset;
    // An onset that has already been rendered is in the output pipeline.
    setMelodyLevels(at);
    if (replacingVoice) {
      for (const source of scheduledVoiceSources) source.stop(at);
      scheduledVoiceSources = [];
      if (firstPass) {
        const partial = startVoice(firstPass, at, offset, false);
        partial.stop(cycleEnd);
        scheduledVoiceSources.push(partial);
      }
      if (nextVoiceLoop) scheduledVoiceSources.push(startVoice(nextVoiceLoop, firstPass ? cycleEnd : at, firstPass ? 0 : offset));
      scheduledVoice = nextVoice;
    }
    if (pending.at(-1)?.at === at) pending.pop();
    if (follow) pending.push({ at, ...followSelection(selection) });
    return at;
  }

  const readOutputTime = createOutputClock(context);
  let frame = 0;
  function followOutput() {
    const time = readOutputTime();
    if (time === undefined || time < start) {
      follow?.();
    } else {
      while (pending[0]?.at <= time) sounding = pending.shift()!;
      const position = (time - start) % loopDuration * rate;
      const index = sounding.notes.findIndex(note => position >= note.start && position < note.end);
      follow?.(index < 0 ? undefined : { index, instrument: sounding.instrument });
    }
    frame = requestAnimationFrame(followOutput);
  }

  function stop() {
    cancelAnimationFrame(frame);
    for (const source of [...sources, ...voiceSources]) {
      source.stop();
      source.disconnect();
    }
    for (const level of Object.values(levels)) level.disconnect();
  }
  if (follow) followOutput();
  return { select, stop };
}

function renderMarimba(context: BaseAudioContext, length: number, timeline: readonly TimedNote[]) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, length, sampleRate);
  const frames = buffer.getChannelData(0);
  for (const { pitch, start, end } of timeline) {
    writeMarimbaNote(frames, Math.round(start * sampleRate), sampleRate, pitch, end - start);
  }
  return buffer;
}

function renderVoiceMelody(
  context: BaseAudioContext, length: number, timeline: readonly TimedNote[], sound: VoiceSound, firstNote = 0,
) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, length, sampleRate);
  const frames = buffer.getChannelData(0);

  for (let index = firstNote; index < timeline.length; index++) {
    const { pitch, start, end } = timeline[index];
    const noteFrames = renderVoiceSound(sound, sampleRate, pitch, end - start);
    const offset = Math.round(start * sampleRate);
    for (let frame = 0; frame < noteFrames.length && offset + frame < length; frame++) {
      frames[offset + frame] += noteFrames[frame];
    }
  }

  // Let the last release ring, then leave a short quiet gap before the repeat.
  if (sound.effect === 'echo' || sound.effect === 'hall') {
    const fadeEnd = length - Math.round(0.04 * sampleRate);
    const fadeLength = Math.round(0.10 * sampleRate);
    for (let frame = fadeEnd - fadeLength; frame < fadeEnd; frame++) {
      frames[frame] *= (fadeEnd - frame) / fadeLength;
    }
    frames.fill(0, fadeEnd);
  }

  return buffer;
}
