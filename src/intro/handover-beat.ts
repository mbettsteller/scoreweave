import { drumMeasureDuration } from '../drum-loop';
import type { ContinuedPlayback } from '../learning-editor/player';

export const introBeatDuration = 8 * drumMeasureDuration;

export function createHandoverBeat(
  { startTime, endTime: initialEnd, outputTime, stopAt, stop: stopPlayback }: ContinuedPlayback,
  onEnd: (reason: 'expired' | 'switched' | 'stopped') => void,
) {
  let endTime = initialEnd;
  let active = true;
  let handoverScheduled = false;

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
