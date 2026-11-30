class VoiceCapture extends AudioWorkletProcessor {
  samples = new Float32Array(2 * sampleRate);
  offset = 0;

  process(inputs) {
    if (!this.samples.length) return false;

    const channel = inputs[0]?.[0];
    const blockSize = channel?.length ?? 128;
    const count = Math.min(blockSize, this.samples.length - this.offset);

    if (channel) this.samples.set(channel.subarray(0, count), this.offset);
    this.offset += count;
    if (this.offset < this.samples.length) return true;

    this.port.postMessage(this.samples, [this.samples.buffer]);
    return false;
  }
}

registerProcessor('voice-capture', VoiceCapture);
