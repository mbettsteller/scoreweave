// Signal-processing building blocks for the K() graph engine.
// Written from public textbook material: linear envelopes, the RBJ audio EQ cookbook
// biquad (https://www.w3.org/TR/audio-eq-cookbook/), a one-pole smoother, a circular-buffer
// delay and the polyBLEP anti-aliasing correction. No code of any other synth was used.

const TAU = Math.PI * 2;

function finite(value: number, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

/** Linear attack, decay, sustain and release driven by a gate. Retriggers from its current level. */
export class AdsrEnvelope {
  private level = 0;
  private stage: 'idle' | 'attack' | 'decay' | 'sustain' | 'release' = 'idle';
  private wasHigh = false;
  private releaseStep = 0;

  constructor(private readonly sampleRate: number) {}

  next(gate: number, attack: number, decay: number, sustain: number, release: number) {
    const high = gate > 0.5;
    sustain = Math.min(1, Math.max(0, finite(sustain)));
    if (high && !this.wasHigh) this.stage = 'attack';
    if (!high && this.wasHigh) {
      this.stage = 'release';
      this.releaseStep = this.level / Math.max(1, Math.max(0, finite(release)) * this.sampleRate);
    }
    this.wasHigh = high;
    switch (this.stage) {
      case 'attack': {
        const step = 1 / Math.max(1, Math.max(0, finite(attack)) * this.sampleRate);
        this.level += step;
        if (this.level >= 1) { this.level = 1; this.stage = 'decay'; }
        break;
      }
      case 'decay': {
        const step = (1 - sustain) / Math.max(1, Math.max(0, finite(decay)) * this.sampleRate);
        this.level -= step;
        if (this.level <= sustain) { this.level = sustain; this.stage = 'sustain'; }
        break;
      }
      case 'sustain':
        this.level = sustain;
        break;
      case 'release':
        this.level -= this.releaseStep;
        if (this.level <= 0) { this.level = 0; this.stage = 'idle'; }
        break;
      default:
    }
    return this.level;
  }
}

/** Attack to one, decay to zero, started by a rising edge of the trigger input. */
export class AdEnvelope {
  private level = 0;
  private stage: 'idle' | 'attack' | 'decay' = 'idle';
  private wasHigh = false;

  constructor(private readonly sampleRate: number) {}

  next(trigger: number, attack: number, decay: number) {
    const high = trigger > 0.5;
    if (high && !this.wasHigh) this.stage = 'attack';
    this.wasHigh = high;
    if (this.stage === 'attack') {
      this.level += 1 / Math.max(1, Math.max(0, finite(attack)) * this.sampleRate);
      if (this.level >= 1) { this.level = 1; this.stage = 'decay'; }
    } else if (this.stage === 'decay') {
      this.level -= 1 / Math.max(1, Math.max(0, finite(decay)) * this.sampleRate);
      if (this.level <= 0) { this.level = 0; this.stage = 'idle'; }
    }
    return this.level;
  }
}

/** Circular buffer delay with a whole-sample delay time. */
export class DelayLine {
  private readonly buffer: Float32Array;
  private position = 0;

  constructor(private readonly sampleRate: number, maxSeconds = 10) {
    this.buffer = new Float32Array(Math.max(2, Math.ceil(sampleRate * maxSeconds) + 1));
  }

  next(input: number, seconds: number) {
    const length = this.buffer.length;
    const samples = Math.min(length - 1, Math.max(0, Math.round(finite(seconds) * this.sampleRate)));
    this.buffer[this.position] = finite(input);
    const read = (this.position - samples + length) % length;
    this.position = (this.position + 1) % length;
    return this.buffer[read];
  }
}

/** One-pole smoother. The time is the time constant: about 63 percent of a step after that long. */
export class Lag {
  private value = 0;

  constructor(private readonly sampleRate: number) {}

  next(input: number, seconds: number) {
    const samples = Math.max(0, finite(seconds)) * this.sampleRate;
    const coefficient = samples < 1 ? 1 : 1 - Math.exp(-1 / samples);
    this.value += (finite(input) - this.value) * coefficient;
    return this.value;
  }
}

export type BiquadKind = 'lowpass' | 'highpass' | 'bandpass';

/** Second-order filter with the RBJ cookbook coefficients (constant 0 dB peak gain for the band-pass). */
export class Biquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private lastCutoff = NaN;
  private lastQ = NaN;

  constructor(private readonly sampleRate: number, private readonly kind: BiquadKind) {}

  private update(cutoff: number, q: number) {
    const limit = this.sampleRate * 0.45;
    const frequency = Math.min(limit, Math.max(10, finite(cutoff, 10)));
    q = Math.min(100, Math.max(0.05, finite(q, Math.SQRT1_2)));
    if (frequency === this.lastCutoff && q === this.lastQ) return;
    this.lastCutoff = frequency;
    this.lastQ = q;
    const w0 = TAU * frequency / this.sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    let b0: number;
    let b1: number;
    let b2: number;
    if (this.kind === 'lowpass') {
      b1 = 1 - cos;
      b0 = b2 = b1 / 2;
    } else if (this.kind === 'highpass') {
      b1 = -(1 + cos);
      b0 = b2 = -b1 / 2;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = -2 * cos / a0;
    this.a2 = (1 - alpha) / a0;
  }

  next(input: number, cutoff: number, q: number) {
    this.update(cutoff, q);
    const x = Math.max(-1e4, Math.min(1e4, finite(input)));
    let y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    if (!Number.isFinite(y)) {
      y = 0;
      this.x1 = this.x2 = this.y1 = 0;
    }
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function polyBlep(phase: number, step: number) {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

export type OscillatorShape = 'sine' | 'saw' | 'square' | 'triangle';

/** Bipolar oscillator, output between -1 and 1, band-limited with polyBLEP for saw and square. */
export class Oscillator {
  private phase = 0;
  private triangle = 0;

  constructor(private readonly sampleRate: number, private readonly shape: OscillatorShape) {}

  next(frequency: number, width = 0.5) {
    const step = Math.min(0.5, Math.abs(finite(frequency)) / this.sampleRate);
    const phase = this.phase;
    let value: number;
    switch (this.shape) {
      case 'sine':
        value = Math.sin(TAU * phase);
        break;
      case 'saw':
        value = 2 * phase - 1 - polyBlep(phase, step);
        break;
      case 'square': {
        const w = Math.min(0.99, Math.max(0.01, finite(width, 0.5)));
        value = (phase < w ? 1 : -1) + polyBlep(phase, step) - polyBlep((phase - w + 1) % 1, step);
        break;
      }
      default: {
        // leaky integral of a band-limited square gives a band-limited triangle
        const square = (phase < 0.5 ? 1 : -1) + polyBlep(phase, step) - polyBlep((phase + 0.5) % 1, step);
        this.triangle = step * 4 * square + (1 - 1e-3) * this.triangle;
        value = this.triangle;
      }
    }
    this.phase = (phase + step) % 1;
    return value;
  }
}
