import type { Hap, Pattern } from '@strudel/core';

const sliceWidth = 1 / 16;
// Bass suggestions sample 32 cycles to detect phrases of up to 16 cycles.
const maxCycles = 32;
const maxSlices = maxCycles / sliceWidth;
const maxEvents = 1024;

type QueryOptions = {
  cps?: number;
  onsetsOnly?: boolean;
};

// Retain events starting in the window and, when needed, events already
// sounding at its start. Looking up several slices must not duplicate them.
export function queryLearningEvents(
  pattern: Pick<Pattern, 'queryArc'>,
  from: number,
  to: number,
  { cps, onsetsOnly = false }: QueryOptions = {},
) {
  const events: Hap[] = [];
  const controls = cps === undefined ? undefined : { _cps: cps };
  let begin = from;
  for (let slice = 0; slice < maxSlices && begin < to && Number.isFinite(begin); slice++) {
    const end = Math.min(begin + sliceWidth, to);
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
