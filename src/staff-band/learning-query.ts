import type { Hap, Pattern } from '@strudel/core';

const sliceWidth = 1 / 16;
// Bass suggestions sample 32 cycles to detect phrases of up to 16 cycles.
const maxSlices = 32 / sliceWidth;
const maxEvents = 1024;

type QueryOptions = {
  cps?: number;
  onsetsOnly?: boolean;
  playbackDeadline?: number;
};

// Retain events starting in the window and, when needed, events already
// sounding at its start. Looking up several slices must not duplicate them.
export function queryLearningEvents(
  pattern: Pick<Pattern, 'queryArc'>,
  from: number,
  to: number,
  { cps, onsetsOnly = false, playbackDeadline }: QueryOptions = {},
) {
  const events: Hap[] = [];
  const controls = cps === undefined ? undefined : { _cps: cps };
  // Widen cycle slices for a fast wall-clock window, up to one cycle per native query.
  // Playback can continue beyond the inspection budget while it has time to schedule.
  const width = Math.min(1, Math.max(sliceWidth, (to - from) / maxSlices));
  let begin = from;
  for (let slice = 0; begin < to && Number.isFinite(begin); slice++) {
    if (slice >= maxSlices && (playbackDeadline === undefined || performance.now() >= playbackDeadline)) break;
    const end = Math.min(from + (slice + 1) * width, to);
    if (end <= begin) break;
    for (const event of pattern.queryArc(begin, end, controls)) {
      if ((onsetsOnly || slice > 0) && !event.hasOnset()) continue;
      if (events.length === maxEvents) return { events, limited: true };
      events.push(event);
    }
    begin = end;
  }
  return { events, limited: begin < to };
}
