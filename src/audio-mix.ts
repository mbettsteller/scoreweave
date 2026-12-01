export const shortAudioRelease = 0.012;

export function mixAudioSamples(
  output: Float32Array, samples: Float32Array, offset: number, cutoff: number, releaseFrames: number,
) {
  const count = Math.min(samples.length, cutoff - offset);
  const fadeFrom = count < samples.length ? Math.max(0, count - releaseFrames) : count;
  for (let frame = 0; frame < fadeFrom; frame++) {
    output[offset + frame] += samples[frame];
  }
  for (let frame = fadeFrom; frame < count; frame++) {
    output[offset + frame] += samples[frame] * (count - 1 - frame) / (count - fadeFrom);
  }
}
