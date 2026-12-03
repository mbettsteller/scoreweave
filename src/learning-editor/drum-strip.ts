import { queryLearningEvents } from '../staff-band/learning-query';
import type { Text } from '@codemirror/state';
import type { Pattern } from '@strudel/core';
import type { LearningEvaluation } from '../staff-band/strudel';
import { parseLine } from './line-vocabulary';
import { playedLineEvents } from './played-events';
import './drum-strip.css';

export type DrumStripSource = { id: string; to: number; line: number; pattern: Pattern; weavable: boolean };

function hasNestedGroups(pattern: string) {
  let depth = 0;
  for (const token of pattern) {
    if (token === '[' && ++depth > 1) return true;
    if (token === ']') depth--;
  }
  return false;
}

export function drumStripSources(doc: Text, result: LearningEvaluation): DrumStripSource[] {
  const sources = new Map<number, DrumStripSource>();
  for (const item of result.patterns) {
    const { line, pattern } = item;
    if (!playedLineEvents(item, result.cps, 2).some(event => event.drum)) continue;
    const source = doc.line(line);
    const block = parseLine(source.text);
    sources.set(line, {
      id: `learning-drum-${line}`,
      to: source.to,
      line,
      pattern,
      weavable: block?.kind === 'drum' && !hasNestedGroups(block.pattern.value),
    });
  }
  return [...sources.values()];
}

const maxSteps = 32;
const tolerance = 1e-6;

function readGrid(pattern: Pattern, cycle: number, cps: number) {
  const boundaries: { from: number; to: number }[] = [];
  try {
    for (const event of queryLearningEvents(pattern, cycle, cycle + 1, { cps }).events) {
      if (!event.whole) return;
      const from = Math.max(0, Number(event.whole.begin) - cycle);
      const to = Math.min(1, Number(event.whole.end) - cycle);
      if (from < to) boundaries.push({ from, to });
    }
  } catch {
    // A pattern may be unqueryable after its first two cycles.
    return;
  }
  const aligned = (endpoint: number, steps: number) => Math.abs(endpoint * steps - Math.round(endpoint * steps)) < tolerance;
  for (let steps = 1; steps <= maxSteps; steps++) {
    if (!boundaries.every(({ from, to }) => aligned(from, steps) && aligned(to, steps))) continue;
    const hits = new Set(boundaries.map(({ from }) => Math.round(from * steps)));
    return Array.from({ length: steps }, (_, index) => hits.has(index));
  }
}

export function drawDrumStrip(container: HTMLElement, source: DrumStripSource, cps: number, label: string) {
  container.className = 'learning-drum-strip';
  container.setAttribute('role', 'img');
  container.setAttribute('aria-label', label);
  const strip = document.createElement('div');
  strip.className = 'learning-drum-grid';
  strip.setAttribute('aria-hidden', 'true');
  container.append(strip);

  const shuttle = document.createElement('span');
  shuttle.className = 'drum-shuttle';
  let lastCycle = -1;
  let lastGrid: string | undefined;
  let steps: HTMLElement[] = [];
  let active: number | undefined;

  function draw(cycle: number) {
    const hits = source.weavable ? readGrid(source.pattern, cycle, cps) : undefined;
    const gridKey = hits?.map(hit => hit ? '1' : '0').join('') ?? '';
    if (gridKey === lastGrid) return;
    lastGrid = gridKey;
    active = undefined;
    container.toggleAttribute('data-plain', !hits);
    steps = hits?.map((hit, index) => {
      const step = document.createElement('span');
      step.className = 'drum-stitch';
      step.dataset.step = String(index + 1);
      step.toggleAttribute('data-woven', hit);
      return step;
    }) ?? [];
    strip.style.setProperty('--learning-drum-steps', String(steps.length));
    strip.replaceChildren(...(steps.length ? [...steps, shuttle] : []));
  }

  function follow(position?: number) {
    const cycle = Math.floor(position ?? 0);
    if (cycle !== lastCycle) {
      draw(cycle);
      lastCycle = cycle;
    }
    const step = position === undefined || !steps.length ? undefined
      : Math.min(steps.length - 1, Math.floor((position - cycle) * steps.length + tolerance));
    shuttle.hidden = step === undefined;
    if (step === active) return;
    if (active !== undefined) steps[active].removeAttribute('data-active');
    if (step !== undefined) {
      steps[step].setAttribute('data-active', '');
      shuttle.toggleAttribute('data-gliding', active !== undefined && step === active + 1);
      shuttle.style.left = `${100 * (step + 0.5) / steps.length}%`;
    }
    active = step;
  }

  follow();
  return { follow };
}
