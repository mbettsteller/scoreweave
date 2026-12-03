import { queryLearningEvents } from '../staff-band/learning-query';
import type { Pattern } from '@strudel/core';
import { readPitch } from '../staff-band/reading';

type Revision = { cycle: number; pattern: Pattern };
type Hole = { start: number; end: number; element: HTMLElement };

const cardCycles = 2;

export function drawPunchCard(container: HTMLElement, pattern: Pattern, label: string) {
  container.className = 'learning-punch-card';
  container.setAttribute('role', 'img');
  container.setAttribute('aria-label', label);
  const grid = document.createElement('div');
  grid.className = 'learning-punch-grid';
  grid.setAttribute('aria-hidden', 'true');
  container.append(grid);

  let revisions: Revision[] = [{ cycle: 0, pattern }];
  let position: number | undefined;
  let windowStart = -1;
  let holes: Hole[] = [];

  function draw(from: number) {
    windowStart = from;
    const events = [];
    for (let cycle = from; cycle < from + cardCycles; cycle++) {
      let revision = revisions[0];
      for (const candidate of revisions) {
        if (candidate.cycle > cycle) break;
        revision = candidate;
      }
      try {
        for (const event of queryLearningEvents(revision.pattern, cycle, cycle + 1).events) {
          if (!event.hasOnset()) continue;
          const start = Number(event.whole.begin);
          const end = Math.min(from + cardCycles, Number(event.whole.end));
          const value = event.value as Record<string, unknown> | null;
          const pitch = readPitch(value)?.midi ?? String(value?.s ?? '');
          if (start < from + cardCycles && end > start) events.push({ start, end, pitch });
        }
      } catch {
        // An event beyond the opening evaluation window may be unavailable.
      }
    }
    const rows = [...new Set(events.map(event => event.pitch))].sort((a, b) => typeof a === 'number' && typeof b === 'number'
      ? b - a : String(a).localeCompare(String(b)));
    const rowCount = Math.max(4, rows.length);
    holes = events.map(({ start, end, pitch }) => {
      const element = document.createElement('span');
      element.className = 'learning-punch-hole';
      element.style.left = `${100 * (start - from) / cardCycles}%`;
      element.style.width = `${100 * (end - start) / cardCycles}%`;
      element.style.top = `${100 * (rows.indexOf(pitch) + (rowCount - rows.length) / 2 + 0.5) / rowCount}%`;
      return { start, end, element };
    });
    grid.replaceChildren(...holes.map(({ element }) => element));
    while (revisions[1]?.cycle <= from) revisions.shift();
  }

  function follow(cycle?: number) {
    if (cycle === undefined && position !== undefined) {
      revisions = [{ pattern: revisions.at(-1)!.pattern, cycle: 0 }];
      windowStart = -1;
    }
    position = cycle;
    const from = Math.floor((cycle ?? 0) / cardCycles) * cardCycles;
    if (from !== windowStart) draw(from);
    for (const hole of holes) {
      hole.element.toggleAttribute('data-sounding', cycle !== undefined && cycle >= hole.start && cycle < hole.end);
    }
  }

  function replacePattern(pattern: Pattern, fromCycle = 0) {
    revisions = [...revisions.filter(revision => revision.cycle < fromCycle), { pattern, cycle: fromCycle }];
    windowStart = -1;
    follow(position);
  }

  follow();
  return { follow, replacePattern };
}
