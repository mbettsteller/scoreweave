import { freq, n, note, Pattern, rand, s, silence, sound, stack } from '@strudel/core';
import { m } from '@strudel/mini';
import { getWidgetID, registerWidgetType, transpiler } from '@strudel/transpiler';

type InlineStaffBand = { kind: 'inline'; id: string; to: number; pattern: Pattern };
type LargeStaffBand = { kind: 'large'; pattern: Pattern };
export type StaffBandSource = InlineStaffBand | LargeStaffBand;

let collectBand: ((pattern: Pattern, id?: string) => void) | undefined;

registerWidgetType('_staff');

Pattern.prototype.staff = function () {
  collectBand?.(this);
  return this;
};

Pattern.prototype._staff = function (id) {
  const line = this.tag(id);
  collectBand?.(line, id);
  return line;
};

const scope = { freq, m, n, note, rand, s, silence, sound, stack };

// Evaluate the app-generated code being shown to the learner. Strudel code is JavaScript.
export function evaluateStaffBandCode(source: string): { pattern: Pattern; bands: StaffBandSource[] } {
  const { output, widgets } = transpiler(source);
  const widgetPositions = new Map(widgets
    .filter(widget => widget.type === '_staff')
    .map(widget => [getWidgetID(widget), widget.to]));
  const inline = new Map<string, InlineStaffBand>();
  const large: LargeStaffBand[] = [];
  const labelled = new Map<string | symbol, Pattern>();
  const previousCollector = collectBand;
  const previousLabel = Pattern.prototype.p;

  collectBand = (pattern, id) => {
    if (id === undefined) {
      large.push({ kind: 'large', pattern });
    } else {
      const to = widgetPositions.get(id);
      if (to !== undefined) inline.set(id, { kind: 'inline', id, to, pattern });
    }
  };
  // The transpiler lowers labels to .p() calls. Collect them locally without starting a REPL.
  Pattern.prototype.p = function (label) {
    if (label.startsWith('_') || label.endsWith('_')) return silence;
    labelled.set(label.includes('$') ? Symbol(label) : label, this);
    return this;
  };

  try {
    const run = Function(...Object.keys(scope), '"use strict";\n' + output);
    const value: unknown = run(...Object.values(scope));
    const pattern = labelled.size ? stack(...labelled.values()) : value instanceof Pattern ? value : silence;
    const inlineInSourceOrder = [...inline.values()].sort((first, second) => first.to - second.to);
    return { pattern, bands: [...inlineInSourceOrder, ...large] };
  } finally {
    collectBand = previousCollector;
    if (previousLabel) Pattern.prototype.p = previousLabel;
    else delete Pattern.prototype.p;
  }
}
