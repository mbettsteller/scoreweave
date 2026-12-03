import { analysers } from '@strudel/webaudio';
import { visualAnalysisDomain, type VisualSource } from './visual-sources';

const sampleInterval = 1 / 60;
const historySeconds = 4;
const historyBytes = 8 * 1024 * 1024;

const audibleFrames = new WeakMap<VisualSource, Float32Array>();

export function readAudibleVisualAnalysis(source: VisualSource) {
  return audibleFrames.get(source);
}

export function createVisualAnalysis(context: AudioContext) {
  const frames: { key: string; time: number; data: Float32Array }[] = [];
  const published = new WeakSet<VisualSource>();
  let bytes = 0;
  let lastSampleTime = -Infinity;

  function sample(sources: readonly VisualSource[], time: number) {
    if (!sources.length && !frames.length) return;
    if (time - lastSampleTime < sampleInterval) return;
    lastSampleTime = time;
    const sampled = new Set<string>();
    for (const { analysisId, kind } of sources) {
      const domain = visualAnalysisDomain(kind);
      if (!analysisId || !domain) continue;
      const analyser = analysers[analysisId];
      const key = `${analysisId}:${domain}`;
      if (!analyser || analyser.context !== context || sampled.has(key)) continue;
      sampled.add(key);
      const data = new Float32Array(analyser.frequencyBinCount);
      if (domain === 'time') analyser.getFloatTimeDomainData(data);
      else analyser.getFloatFrequencyData(data);
      frames.push({ key, time, data });
      bytes += data.byteLength;
    }
    while (frames[0] && (bytes > historyBytes || time - frames[0].time > historySeconds)) {
      bytes -= frames.shift()!.data.byteLength;
    }
  }

  function frameAt(key: string, outputTime: number) {
    for (let index = frames.length - 1; index >= 0; index--) {
      const frame = frames[index];
      if (frame.key === key && frame.time <= outputTime) return frame;
    }
  }

  function publish(sources: readonly VisualSource[], outputTime: number) {
    for (const source of sources) {
      const domain = visualAnalysisDomain(source.kind);
      if (!source.analysisId || !domain) continue;
      const key = `${source.analysisId}:${domain}`;
      // These windows end at their render timestamps. Newer frames can contain
      // audio that has entered the graph but has yet to reach the output.
      const frame = frameAt(key, outputTime);
      if (frame) {
        published.add(source);
        audibleFrames.set(source, frame.data);
      } else if (!published.has(source)) {
        audibleFrames.delete(source);
      }
    }
  }

  return { sample, publish };
}
