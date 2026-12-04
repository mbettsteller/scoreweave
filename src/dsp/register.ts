import { getFrequencyFromValue, registerChainEffect, registerWorklet } from '@strudel/webaudio';
import processorUrl from './processor.ts?worker&url';
import { compileGraph } from './graph';

let registered = false;
const reported = new Set<string>();

/** Lets SuperDough play events that carry K() code: adds the graph worklet and the chain effect. */
export function registerGraphSound() {
  if (registered) return;
  registered = true;
  registerWorklet(processorUrl);
  registerChainEffect('workletSrc', ({ audioContext, value, start, gateEnd, releaseEnd }) => {
    const source = String(value.workletSrc);
    let graph;
    try {
      graph = compileGraph(source);
    } catch (error) {
      if (!reported.has(source)) {
        reported.add(source);
        console.warn(error instanceof Error ? error.message : String(error));
      }
      return undefined;
    }
    // Only plain numbers go to the worklet. Anything else (a note name, a missing slot) reads as 0.
    const inputs = (Array.isArray(value.workletInputs) ? value.workletInputs : [])
      .map(input => (typeof input === 'number' && Number.isFinite(input) ? input : 0));
    return new AudioWorkletNode(audioContext, 'scoreweave-graph', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      processorOptions: { graph, inputs, frequency: getFrequencyFromValue(value), start, gateEnd, releaseEnd },
    });
  });
}
