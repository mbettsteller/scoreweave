import {
  AdEnvelope, AdsrEnvelope, Biquad, DelayLine, Lag, Oscillator,
} from './cores';

/** One node of a compiled K() graph. `args` are indexes of earlier nodes. */
export type GraphNode = { op: string; args: number[]; value?: number };
export type GraphData = { nodes: GraphNode[]; outputs: number[] };

export type BlockInputs = {
  /** Note frequency in Hz (the sFreq signal). */
  frequency: number;
  /** Gate signal (the sGate signal), one value per frame. */
  gate: (frame: number) => number;
  /** Optional audio input (the audioin() signal), mono, one value per frame. */
  audio?: (frame: number) => number;
};

/**
 * Cutoff convention of the filters (our own choice): a signal from 0 to 1 sweeps 20 Hz to 20 kHz
 * exponentially, so an envelope can drive it directly; a value above 1 is a frequency in Hz.
 */
export function cutoffToHertz(value: number) {
  if (!(value === value)) return 20;
  if (value > 1) return value;
  return 20 * 1000 ** Math.min(1, Math.max(0, value));
}

type Step = (values: Float64Array, context: { gate: number; audio: number }) => number;

function safe(value: number) {
  return Number.isFinite(value) ? value : 0;
}

/** Runs a compiled graph one sample at a time. */
export class GraphRunner {
  private readonly steps: Step[];
  private readonly values: Float64Array;
  private readonly outputs: number[];
  private seed = 0x2545f491;

  constructor(graph: GraphData, private readonly sampleRate: number, private readonly inputs: readonly (number | null)[], private readonly frequency: number) {
    this.values = new Float64Array(graph.nodes.length);
    this.outputs = graph.outputs;
    this.steps = graph.nodes.map(node => this.step(node));
  }

  private random() {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return ((x >>> 0) / 0xffffffff) * 2 - 1;
  }

  private step({ op, args, value = 0 }: GraphNode): Step {
    const [a, b, c, d, e] = args;
    const rate = this.sampleRate;
    switch (op) {
      case 'const': return () => value;
      case 'input': return () => safe(Number(this.inputs[value] ?? 0));
      case 'freq': return () => this.frequency;
      case 'gate': return (_, context) => context.gate;
      case 'audioin': return (_, context) => context.audio;
      case 'add': return v => v[a] + v[b];
      case 'sub': return v => v[a] - v[b];
      case 'mul': return v => v[a] * v[b];
      case 'div': return v => (v[b] === 0 ? 0 : v[a] / v[b]);
      case 'mod': return v => (v[b] === 0 ? 0 : ((v[a] % v[b]) + v[b]) % v[b]);
      case 'min': return v => Math.min(v[a], v[b]);
      case 'max': return v => Math.max(v[a], v[b]);
      case 'pow': return v => safe(v[a] ** v[b]);
      case 'abs': return v => Math.abs(v[a]);
      case 'neg': return v => -v[a];
      case 'tanh': return v => Math.tanh(v[a]);
      case 'clip': return v => Math.min(v[c], Math.max(v[b], v[a]));
      case 'range': return v => v[b] + (v[a] + 1) / 2 * (v[c] - v[b]);
      case 'noise': return () => this.random();
      case 'sine': case 'saw': case 'triangle': case 'square': {
        const oscillator = new Oscillator(rate, op);
        return v => oscillator.next(v[a], b === undefined ? 0.5 : v[b]);
      }
      case 'lag': { const lag = new Lag(rate); return v => lag.next(v[a], v[b]); }
      case 'delay': { const delay = new DelayLine(rate, 10); return v => delay.next(v[a], v[b]); }
      case 'adsr': {
        const envelope = new AdsrEnvelope(rate);
        return v => envelope.next(v[a], v[b], v[c], v[d], v[e]);
      }
      case 'ad': { const envelope = new AdEnvelope(rate); return v => envelope.next(v[a], v[b], v[c]); }
      case 'lowpass': case 'highpass': case 'bandpass': {
        const filter = new Biquad(rate, op);
        return v => filter.next(v[a], cutoffToHertz(v[b]), v[c]);
      }
      default: throw new Error(`Unknown graph operation: ${op}`);
    }
  }

  /** Sum of the .out() signals for one frame. */
  next(gate: number, audio: number) {
    const context = { gate, audio };
    const { values, steps } = this;
    for (let i = 0; i < steps.length; i++) values[i] = safe(steps[i](values, context));
    let sum = 0;
    for (const output of this.outputs) sum += values[output];
    return sum;
  }
}

/** Offline render of a graph, used by the tests and as the reference for the worklet. */
export function renderGraph(
  graph: GraphData, sampleRate: number, frames: number, inputs: BlockInputs, patternInputs: readonly (number | null)[] = [],
) {
  const runner = new GraphRunner(graph, sampleRate, patternInputs, inputs.frequency);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) out[i] = runner.next(inputs.gate(i), inputs.audio?.(i) ?? 0);
  return out;
}
