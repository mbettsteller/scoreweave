import { demoMelody, demoSecondsPerBeat, semitonesAboveC } from './instrument-demo-score';
import { createOutputClock } from './output-clock';
import { renderVoiceSound, type VoiceSound } from './voice-sound';
import pianoUrl from './assets/demo-piano.wav?url';

const sketchSampleRate = 22_050;
export type DemoInstrument = 'piano' | 'marimba' | 'voice';
export type MelodySelection = { instrument: DemoInstrument; voice?: VoiceSound };
export type MelodyEvent = { index: number; instrument: DemoInstrument };

// The listening sketch rounds its cut points to an even frame on a tie.
function clipTime(beats: number) {
  const frame = beats * demoSecondsPerBeat * sketchSampleRate;
  return (frame % 2 === 0.5 ? Math.floor(frame) : Math.round(frame)) / sketchSampleRate;
}

export const melodyTimeline = demoMelody.map(({ beat, gate }) => {
  const start = clipTime(beat);
  return { start, end: start + clipTime(gate) };
});

export async function loadClip(context: BaseAudioContext, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Instrument demo audio request failed (${response.status})`);
  return context.decodeAudioData(await response.arrayBuffer());
}

type MelodyBuffers = {
  piano: AudioBuffer;
  buffer: (selection: MelodySelection) => AudioBuffer | undefined;
};

const loads = new WeakMap<BaseAudioContext, Promise<MelodyBuffers>>();

export function loadMelody(context: BaseAudioContext) {
  let loading = loads.get(context);
  if (!loading) {
    loading = loadClip(context, pianoUrl).then(piano => {
      let marimba: AudioBuffer | undefined;
      const voices = new WeakMap<VoiceSound, AudioBuffer>();
      return {
        piano,
        buffer({ instrument, voice }: MelodySelection) {
          if (instrument === 'piano') return piano;
          if (instrument === 'marimba') return marimba ??= renderMarimba(context, piano.length);
          if (!voice) return;
          let buffer = voices.get(voice);
          if (!buffer) {
            buffer = renderVoiceMelody(context, piano.length, voice);
            voices.set(voice, buffer);
          }
          return buffer;
        },
      };
    }).catch(error => {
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
  follow?: (event?: MelodyEvent) => void,
) {
  let selection = initial;
  const malletLoop = buffers.buffer({ instrument: 'marimba' })!;
  const initialVoiceLoop = initial.instrument === 'voice' ? buffers.buffer(initial) : undefined;
  const rate = buffers.piano.duration / loopDuration;
  const levels = {
    piano: context.createGain(),
    marimba: context.createGain(),
    voice: context.createGain(),
  };
  let soundingInstrument = selection.instrument;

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
  const sources = [
    startSource(buffers.piano, levels.piano),
    startSource(malletLoop, levels.marimba),
  ];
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
    const index = melodyTimeline.findIndex(note => cycleStart + note.start / rate > rendered);
    const cycleEnd = cycleStart + loopDuration;
    return index < 0
      ? { at: cycleEnd, offset: 0, index: 0, cycleEnd }
      : { at: cycleStart + melodyTimeline[index].start / rate, offset: melodyTimeline[index].start, index, cycleEnd };
  }

  const pending: { at: number; instrument: DemoInstrument }[] = [];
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
        firstPass = renderVoiceMelody(context, buffers.piano.length, nextVoice, onset.index);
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
    if (follow) pending.push({ at, instrument: selection.instrument });
    return at;
  }

  const readOutputTime = createOutputClock(context);
  let frame = 0;
  function followOutput() {
    const time = readOutputTime();
    if (time === undefined || time < start) {
      follow?.();
    } else {
      while (pending[0]?.at <= time) soundingInstrument = pending.shift()!.instrument;
      const position = (time - start) % loopDuration * rate;
      const index = melodyTimeline.findIndex(note => position >= note.start && position < note.end);
      follow?.(index < 0 ? undefined : { index, instrument: soundingInstrument });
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

const marimbaGain = 0.75;
const marimbaModes = [
  { ratio: 1, amplitude: 0.59, decay: 0.134 },
  { ratio: 4, amplitude: 0.32, decay: 0.041 },
  { ratio: 9.9, amplitude: 0.17, decay: 0.017 },
  { ratio: 15.4, amplitude: 0.045, decay: 0.006 },
];

function renderMarimba(context: BaseAudioContext, length: number) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, length, sampleRate);
  const frames = buffer.getChannelData(0);
  for (const [index, { pitch, gate }] of demoMelody.entries()) {
    const start = Math.round(melodyTimeline[index].start * sampleRate);
    const duration = clipTime(gate);
    const count = Math.round(duration * sampleRate);
    const fundamental = 440 * 2 ** ((semitonesAboveC[pitch] - 9) / 12);
    // A wooden mallet strike gives way to the bar's fundamental as the higher modes decay.
    for (let frame = 0; frame < count; frame++) {
      const time = frame / sampleRate;
      const envelope = Math.min(time / 0.0014, 1, (duration - time) / 0.025);
      let sample = 0;
      for (const { ratio, amplitude, decay } of marimbaModes) {
        sample += amplitude * Math.sin(2 * Math.PI * fundamental * ratio * time) * Math.exp(-time / decay);
      }
      frames[start + frame] = marimbaGain * envelope * sample;
    }
  }
  return buffer;
}

function renderVoiceMelody(context: BaseAudioContext, length: number, sound: VoiceSound, firstNote = 0) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, length, sampleRate);
  const frames = buffer.getChannelData(0);

  for (let index = firstNote; index < demoMelody.length; index++) {
    const { pitch } = demoMelody[index];
    const { start, end } = melodyTimeline[index];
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
