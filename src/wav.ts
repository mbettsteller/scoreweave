export function pcmWav(frames: Float32Array, sampleRate: number) {
  const headerSize = 44;
  const bytesPerFrame = 2;
  const dataSize = frames.length * bytesPerFrame;
  const wav = new Uint8Array(headerSize + dataSize);
  const view = new DataView(wav.buffer);
  const text = new TextEncoder();

  wav.set(text.encode('RIFF'), 0);
  view.setUint32(4, wav.length - 8, true);
  wav.set(text.encode('WAVEfmt '), 8);
  view.setUint32(16, 16, true); // PCM format chunk size
  view.setUint16(20, 1, true); // PCM encoding
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true); // Bits per sample
  wav.set(text.encode('data'), 36);
  view.setUint32(40, dataSize, true);

  for (let frame = 0; frame < frames.length; frame++) {
    const sample = Math.max(-32768, Math.min(32767, Math.round(frames[frame] * 32768)));
    view.setInt16(headerSize + frame * bytesPerFrame, sample, true);
  }

  return new Blob([wav], { type: 'audio/wav' });
}
