import { semitonesAboveC, type CMajorPitch } from './phrase';

const marimbaGain = 0.75;
const marimbaModes = [
  { ratio: 1, amplitude: 0.59, decay: 0.134 },
  { ratio: 4, amplitude: 0.32, decay: 0.041 },
  { ratio: 9.9, amplitude: 0.17, decay: 0.017 },
  { ratio: 15.4, amplitude: 0.045, decay: 0.006 },
];

export function writeMarimbaNote(
  frames: Float32Array, start: number, sampleRate: number, pitch: CMajorPitch, duration: number,
) {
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
