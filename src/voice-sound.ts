import { semitonesAboveC, type CMajorPitch } from './phrase';

const peakLevel = 0.65;
const echoReflections = [
  { delay: 0.2, gain: 0.32 },
  { delay: 0.4, gain: 0.16 },
  { delay: 0.6, gain: 0.08 },
];
// Unevenly spaced reflections blend into one decay in the hall.
const hallReflections = [
  31, 46, 64, 79, 101, 127, 142, 163, 181, 211, 234, 263, 282, 301, 323, 347,
  376, 400, 426, 451, 473, 502, 528, 556, 578, 602, 629, 657, 682, 706, 741,
  771, 804, 828, 862, 889, 917, 949, 983, 1019, 1046,
].map(milliseconds => ({
  delay: milliseconds / 1000,
  gain: 0.12 * Math.exp(-milliseconds / 490) * Math.min(1, (1100 - milliseconds) / 180),
}));

export const voiceEffects = ['none', 'echo', 'hall', 'robot'] as const;
export type VoiceEffect = typeof voiceEffects[number];

export type VoiceSound = {
  samples: Float32Array<ArrayBuffer>;
  sampleRate: number;
  trimStart: number;
  trimEnd: number;
  effect: VoiceEffect;
};

export type VoiceTrimBoundary = 'trimStart' | 'trimEnd';
export type VoiceSoundEdit = { boundary: VoiceTrimBoundary; frame: number } | { effect: VoiceEffect };

function minimumTrimLength(sampleRate: number, frames: number) {
  return Math.min(frames, Math.round(sampleRate * 0.1));
}

export function voiceTrimLimits(boundary: VoiceTrimBoundary, sound: VoiceSound) {
  const minimum = minimumTrimLength(sound.sampleRate, sound.samples.length);
  return boundary === 'trimStart'
    ? { min: 0, max: sound.trimEnd - minimum }
    : { min: sound.trimStart + minimum, max: sound.samples.length };
}

export function editVoiceSound(sound: VoiceSound, edit: VoiceSoundEdit) {
  if ('effect' in edit) return sound.effect === edit.effect ? sound : { ...sound, effect: edit.effect };
  const { boundary, frame } = edit;
  const { min, max } = voiceTrimLimits(boundary, sound);
  const position = Math.max(min, Math.min(max, frame));
  return sound[boundary] === position ? sound : { ...sound, [boundary]: position };
}

export function prepareVoiceSound(samples: Float32Array<ArrayBuffer>, sampleRate: number): VoiceSound {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));

  if (peak === 0) return { samples, sampleRate, trimStart: 0, trimEnd: samples.length, effect: 'none' };

  const silenceThreshold = peak * 0.08;
  const first = samples.findIndex(sample => Math.abs(sample) >= silenceThreshold);
  let last = samples.length - 1;
  while (last >= 0 && Math.abs(samples[last]) < silenceThreshold) last--;
  const minimumLength = minimumTrimLength(sampleRate, samples.length);
  const centeredStart = Math.floor((first + last + 1 - minimumLength) / 2);
  const trimStart = Math.max(0, Math.min(first, centeredStart, samples.length - minimumLength));
  const trimEnd = Math.min(samples.length, Math.max(last + 1, trimStart + minimumLength));
  const gain = peakLevel / peak;

  return { samples: samples.map(sample => sample * gain), sampleRate, trimStart, trimEnd, effect: 'none' };
}

function voicePlayback(sound: VoiceSound, sampleRate: number, pitch: CMajorPitch, gate: number) {
  const step = sound.sampleRate / sampleRate * 2 ** (semitonesAboveC[pitch] / 12);
  const count = Math.min(Math.floor((sound.trimEnd - sound.trimStart) / step), Math.round(gate * sampleRate));
  return { step, count };
}

export function voiceSoundDirectDuration(sound: VoiceSound, sampleRate: number, pitch: CMajorPitch, gate: number) {
  return voicePlayback(sound, sampleRate, pitch, gate).count / sampleRate;
}

export function renderVoiceSound(sound: VoiceSound, sampleRate: number, pitch: CMajorPitch = 'C4', gate = Infinity) {
  const { step, count } = voicePlayback(sound, sampleRate, pitch, gate);
  const frames = new Float32Array(count);

  for (let frame = 0; frame < count; frame++) {
    const position = sound.trimStart + frame * step;
    const index = Math.floor(position);
    const fraction = position - index;
    const first = sound.samples[index];
    const next = index + 1 < sound.trimEnd ? sound.samples[index + 1] : first;
    const envelope = Math.min(frame / (0.005 * sampleRate), 1, (count - 1 - frame) / (0.012 * sampleRate));
    frames[frame] = (first + (next - first) * fraction) * envelope;
  }

  if (sound.effect === 'echo') return addReflections(frames, sampleRate, 0.74, echoReflections);
  if (sound.effect === 'hall') return addReflections(frames, sampleRate, 0.68, hallReflections);
  if (sound.effect === 'robot') {
    // Amplitude modulation adds a mechanical buzz while preserving the played note.
    const radiansPerFrame = 2 * Math.PI * 55 / sampleRate;
    for (let frame = 0; frame < frames.length; frame++) {
      frames[frame] *= 0.66 + 0.34 * Math.cos(frame * radiansPerFrame);
    }
  }
  return frames;
}

function addReflections(
  dry: Float32Array<ArrayBuffer>,
  sampleRate: number,
  dryGain: number,
  reflections: readonly { delay: number; gain: number }[],
) {
  if (dry.length === 0) return dry;
  const tail = Math.round(reflections.at(-1)!.delay * sampleRate);
  const wet = new Float32Array(dry.length + tail);
  for (let frame = 0; frame < dry.length; frame++) wet[frame] = dry[frame] * dryGain;
  for (const { delay, gain } of reflections) {
    const offset = Math.round(delay * sampleRate);
    for (let frame = 0; frame < dry.length; frame++) wet[frame + offset] += dry[frame] * gain;
  }
  return wet;
}
