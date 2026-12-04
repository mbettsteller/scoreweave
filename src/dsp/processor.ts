// AudioWorklet processor for K() graphs. Runs one compiled graph for the length of one event.
import { GraphRunner, type GraphData } from './runner';

declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, processor: new (options: never) => AudioWorkletProcessor): void;

type Options = {
  processorOptions: {
    graph: GraphData;
    inputs: (number | null)[];
    frequency: number;
    start: number;
    gateEnd: number;
    releaseEnd: number;
  };
};

class GraphProcessor extends AudioWorkletProcessor {
  private readonly runner: GraphRunner;
  private readonly start: number;
  private readonly gateEnd: number;
  private readonly releaseEnd: number;

  constructor(options: Options) {
    super();
    const { graph, inputs, frequency, start, gateEnd, releaseEnd } = options.processorOptions;
    this.runner = new GraphRunner(graph, sampleRate, inputs, frequency);
    this.start = start;
    this.gateEnd = gateEnd;
    this.releaseEnd = releaseEnd;
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const output = outputs[0];
    const input = inputs[0] ?? [];
    const frames = output[0]?.length ?? 0;
    for (let i = 0; i < frames; i++) {
      const time = (currentFrame + i) / sampleRate;
      const gate = time >= this.start && time < this.gateEnd ? 1 : 0;
      let audio = 0;
      for (const channel of input) audio += channel[i] ?? 0;
      if (input.length) audio /= input.length;
      const sample = time >= this.releaseEnd ? 0 : this.runner.next(gate, audio);
      for (const channel of output) channel[i] = sample;
    }
    return (currentFrame + frames) / sampleRate < this.releaseEnd + 0.05;
  }
}

registerProcessor('scoreweave-graph', GraphProcessor);
