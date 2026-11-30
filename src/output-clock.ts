type AudioClock = Pick<AudioContext, 'state' | 'currentTime'> &
  Partial<Pick<AudioContext, 'getOutputTimestamp' | 'baseLatency' | 'outputLatency'>>;

const clockToleranceMs = 5;
const maxTimestampAgeMs = 100;

function reportedLatency(latency = 0) {
  return Number.isFinite(latency) && latency >= 0 ? latency : 0;
}

export function createOutputClock(context: AudioClock, now = () => performance.now()) {
  let previous = 0;
  let lastTimestamp: Required<AudioTimestamp> | undefined;

  return () => {
    if (context.state !== 'running') {
      lastTimestamp = undefined;
      return;
    }
    const { contextTime = NaN, performanceTime = NaN } = context.getOutputTimestamp?.() ?? {};
    const sampledAt = now();
    const renderTime = context.currentTime;
    if (!Number.isFinite(renderTime) || renderTime < 0) return;

    let outputTime: number | undefined;
    if (Number.isFinite(contextTime) && contextTime >= 0
      && Number.isFinite(performanceTime) && performanceTime > 0) {
      const age = sampledAt - performanceTime;
      const projected = contextTime + age / 1000;
      const latest = renderTime + clockToleranceMs / 1000;
      // Allow adjacent reads and clock rounding, and bound the extrapolation.
      if (age >= -clockToleranceMs && age <= maxTimestampAgeMs
        && contextTime <= latest && projected <= latest) {
        outputTime = Math.min(renderTime, projected);
        lastTimestamp = { contextTime, performanceTime };
      }
    }

    // Bridge rejected readings only while the last usable timestamp is still fresh.
    if (outputTime === undefined && lastTimestamp) {
      const age = sampledAt - lastTimestamp.performanceTime;
      if (age >= -clockToleranceMs && age <= maxTimestampAgeMs) {
        outputTime = Math.min(renderTime, lastTimestamp.contextTime + age / 1000);
      }
    }

    outputTime ??= renderTime - reportedLatency(context.baseLatency) - reportedLatency(context.outputLatency);
    // Switching sources can briefly put the estimate behind the previous frame.
    previous = Math.max(previous, outputTime);
    return previous;
  };
}
