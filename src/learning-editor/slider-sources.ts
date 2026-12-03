import { ref, type Pattern } from '@strudel/core';
import type { Widget } from '@strudel/transpiler';

export type LiveSlider = {
  id: string;
  from: number;
  to: number;
  min: number;
  max: number;
  step: number | 'any';
  value: number;
};

function finite(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function collectLearningSliders(widgets: readonly Widget[]) {
  const positions = new Map<string, { from: number; to: number }>(widgets.flatMap(widget => widget.type === 'slider' && 'from' in widget && typeof widget.from === 'number'
    ? [[`slider_${widget.from}`, { from: widget.from, to: widget.to }] as const] : []));
  const sliders = new Map<string, LiveSlider>();
  const cells = new Map<string, { value: number }>();

  function sliderWithID(id: string, value: number, min?: unknown, max?: unknown, step?: unknown): Pattern {
    const cell = cells.get(id) ?? { value };
    cell.value = value;
    cells.set(id, cell);
    const position = positions.get(id);
    if (position && Number.isFinite(value)) {
      const lower = finite(min, 0);
      const upper = Math.max(lower, finite(max, 1));
      const interval = finite(step, (upper - lower) / 1000);
      sliders.set(id, {
        id, ...position, min: lower, max: upper, step: interval > 0 ? interval : 'any',
        get value() { return cell.value; },
        set value(next) { cell.value = next; },
      });
    }
    return ref(() => cell.value);
  }
  return { sliderWithID, sliders };
}
