import { drumMeasureDuration } from '../drum-loop';

export const introBeatDuration = 8 * drumMeasureDuration;

export type RunningIntroBeat = {
  /** The opening measure boundary in seconds on the AudioContext shared by both players. */
  startTime: number;
  /** Reads the audible position on the same timeline as startTime. */
  outputTime: () => number | undefined;
  /** Sets or shortens a render-clock cutoff. The Intro player owns its cleanup at that time. */
  stopAt: (time: number) => void;
  stop: () => void;
};

export function createHandoverBeat(
  { startTime, outputTime, stopAt, stop: stopPlayback }: RunningIntroBeat,
  onEnd: (reason: 'expired' | 'switched' | 'stopped') => void,
) {
  let endTime = startTime + introBeatDuration;
  let active = true;
  let handoverScheduled = false;
  stopAt(endTime);

  /** Takes a render-safe earliest time and returns the shared cutoff and start, if any. */
  function scheduleHandover(earliestTime: number) {
    if (!active || handoverScheduled || !Number.isFinite(earliestTime)) return;
    const audibleTime = outputTime() ?? startTime;

    const earliest = Math.max(audibleTime, earliestTime);
    const measure = Math.max(1, Math.floor((earliest - startTime) / drumMeasureDuration));
    let boundary = startTime + measure * drumMeasureDuration;
    // Compare context times so a rounded cycle position cannot skip a valid downbeat.
    if (boundary <= audibleTime || boundary < earliestTime) {
      boundary = startTime + (measure + 1) * drumMeasureDuration;
    }
    if (boundary > endTime) return;

    if (boundary < endTime) {
      stopAt(boundary);
      endTime = boundary;
    }
    handoverScheduled = true;
    return boundary;
  }

  /** Call from the view's output follower. The player has already scheduled the audio cutoff. */
  function update() {
    if (!active) return;
    const audibleTime = outputTime();
    if (audibleTime === undefined || audibleTime < endTime) return;
    active = false;
    onEnd(handoverScheduled ? 'switched' : 'expired');
  }

  /** Release immediately and suppress view callbacks during teardown. */
  function cancel() {
    if (!active) return;
    active = false;
    stopPlayback();
  }

  function stop() {
    if (!active) return;
    cancel();
    onEnd('stopped');
  }

  return { scheduleHandover, update, stop, cancel };
}
