import {
  arrange, cat, choose, chooseCycles, every, fast, fastcat, freq, irand, n, note, noteToMidi, Pattern, pure,
  rand, rev, s, seq, sequence, silence, slow, slowcat, sound, stack, timeCat,
} from '@strudel/core';
import { h, m, mini, minify } from '@strudel/mini';
import { getWidgetID, registerWidgetType, transpiler } from '@strudel/transpiler';
import { parse } from 'acorn';
import { runLearningExpressions, transpileLearningExpressions } from './learning-expressions';
import { learningLiteralControls } from './learning-literal-controls';

type InlineStaffBand = { kind: 'inline'; id: string; to: number; pattern: Pattern };
type LargeStaffBand = { kind: 'large'; pattern: Pattern };
export type StaffBandSource = InlineStaffBand | LargeStaffBand;

let collectBand: ((pattern: Pattern, id?: string) => void) | undefined;
let collectPunchCard: ((pattern: Pattern, id: string) => void) | undefined;

registerWidgetType('_staff');
registerWidgetType('_pianoroll');

Pattern.prototype.staff = function () {
  collectBand?.(this);
  return this;
};

Pattern.prototype._staff = function (id) {
  const line = this.tag(id);
  collectBand?.(line, id);
  return line;
};

// Keep local bindings to pattern construction and transformation from the pinned packages.
const scope = {
  arrange, cat, choose, chooseCycles, every, fast, fastcat, freq, h, irand, m, mini, minify, n, note,
  pure, rand, rev, s, seq, sequence, silence, slow, slowcat, sound, stack, timeCat,
};
const scopeNames = Object.keys(scope);
const scopeValues = Object.values(scope);

function collectStaffBands(
  { output, widgets = [] }: ReturnType<typeof transpiler>,
  run: (output: string) => unknown,
  collectLine: (pattern: Pattern, label: string) => void = () => {},
  collectWidgetLine: (id: string) => void = () => {},
) {
  const widgetPositions = new Map(widgets
    .filter(widget => widget.type === '_staff' || widget.type === '_pianoroll')
    .map(widget => [getWidgetID(widget), widget.to]));
  const inline = new Map<string, InlineStaffBand>();
  const punchCards = new Map<string, InlineStaffBand>();
  const large: LargeStaffBand[] = [];
  const labelled = new Map<string | symbol, Pattern>();
  const previousCollector = collectBand;
  const previousPunchCollector = collectPunchCard;
  const previousLabel = Pattern.prototype.p;
  const previousPianoRoll = Pattern.prototype._pianoroll;

  collectBand = (pattern, id) => {
    if (id === undefined) {
      large.push({ kind: 'large', pattern });
    } else {
      const to = widgetPositions.get(id);
      if (to !== undefined) {
        inline.set(id, { kind: 'inline', id, to, pattern });
        collectWidgetLine(id);
      }
    }
  };
  collectPunchCard = (pattern, id) => {
    const to = widgetPositions.get(id);
    if (to !== undefined) {
      punchCards.set(id, { kind: 'inline', id, to, pattern });
      collectWidgetLine(id);
    }
  };
  Pattern.prototype._pianoroll = function (id) {
    const line = this.tag(id);
    collectPunchCard?.(line, id);
    return line;
  };
  // The transpiler lowers labels to .p() calls. Collect them locally without starting a REPL.
  Pattern.prototype.p = function (label) {
    if (label.startsWith('_') || label.endsWith('_')) return silence;
    labelled.set(label.includes('$') ? Symbol(label) : label, this);
    collectLine(this, label);
    return this;
  };

  try {
    const value = run(output);
    const pattern = labelled.size ? stack(...labelled.values()) : value instanceof Pattern ? value : silence;
    const inlineInSourceOrder = [...inline.values()].sort((first, second) => first.to - second.to);
    return { pattern, bands: [...inlineInSourceOrder, ...large], punchCards: [...punchCards.values()] };
  } finally {
    collectBand = previousCollector;
    collectPunchCard = previousPunchCollector;
    if (previousPianoRoll) Pattern.prototype._pianoroll = previousPianoRoll;
    else delete Pattern.prototype._pianoroll;
    if (previousLabel) Pattern.prototype.p = previousLabel;
    else delete Pattern.prototype.p;
  }
}

// The Tune supplies app-generated code with constrained tokens.
export function evaluateStaffBandCode(source: string): { pattern: Pattern; bands: StaffBandSource[] } {
  return collectStaffBands(transpiler(source), output => {
    const run = Function(...scopeNames, `"use strict";\n{\n${output}\n}`);
    return run(...scopeValues) as unknown;
  });
}

export type LearningLine = { line: number; pattern: Pattern; sounds: string[] };
export type LearningEvaluation = {
  ok: true;
  patterns: LearningLine[];
  bands: (InlineStaffBand & { line: number })[];
  punchCards: (InlineStaffBand & { line: number })[];
  locations: [number, number][];
  cps: number;
};
export type LearningError = { line?: number; position?: number; kind: 'syntax' | 'function' | 'pattern'; raw: string; functionName?: string };
export type LearningResult = LearningEvaluation | { ok: false; error: LearningError };

export function evaluateLearningCode(source: string): LearningResult {
  let cps = 112 / 4 / 60;
  if (!source.trim()) return { ok: true, patterns: [], bands: [], punchCards: [], locations: [], cps };
  let line: number | undefined;
  let statementIndex: number | undefined;
  let kind: LearningError['kind'] = 'syntax';
  const labelled = new Map<string | symbol, Omit<LearningLine, 'sounds'> & { statementIndex?: number }>();
  const widgetStatements = new Map<string, number>();

  try {
    if (source.length > 32_000) throw new Error('This program is too long to play in the editor.');
    const { body } = parse(source, { ecmaVersion: 2022, locations: true, allowAwaitOutsideFunction: true });
    if (!body.length) return { ok: true, patterns: [], bands: [], punchCards: [], locations: [], cps };
    const program = transpileLearningExpressions(source);
    kind = 'pattern';
    const setcpm = (value: unknown) => {
      const speed = typeof value === 'number' ? value / 60 : NaN;
      if (!Number.isFinite(speed) || speed < 1 / 60 || speed > 2) {
        throw new Error('Tempo must be between 1 and 120 cycles per minute.');
      }
      cps = speed;
    };
    const setcps = (value: unknown) => setcpm(Number(value) * 60);
    const bindings = { setcpm, setCpm: setcpm, setcps, setCps: setcps };
    const { bands, pattern, punchCards } = collectStaffBands(program, () =>
      runLearningExpressions(program, bindings, (sourceLine, index) => {
        line = sourceLine;
        statementIndex = index;
      }), (pattern, label) => {
      if (line !== undefined) labelled.set(label.includes('$') ? Symbol(label) : label, { line, pattern, statementIndex });
    }, id => {
      if (statementIndex !== undefined) widgetStatements.set(id, statementIndex);
    });
    const lines = [...labelled.values()].sort((a, b) => a.line - b.line);
    const hasLabels = body.some(node => node.type === 'LabeledStatement');
    if (!hasLabels && !lines.length && pattern !== silence && line !== undefined) {
      lines.push({ line, pattern, statementIndex });
    }
    const patterns: LearningLine[] = [];
    for (const item of lines) {
      line = item.line;
      // Check every literal in finite Mini Notation without querying its full playback period.
      const literals = learningLiteralControls(item.statementIndex === undefined ? undefined : body[item.statementIndex]);
      for (const note of literals.notes) noteToMidi(note);
      const sounds = new Set(literals.sounds);
      for (const event of item.pattern.queryArc(0, 2, { _cps: cps })) {
        if (typeof event.value !== 'object' || event.value === null) {
          throw new Error('Expected a note or sound pattern.');
        }
        const { note, s, bank } = event.value as Record<string, unknown>;
        if (typeof note === 'string' && Number.isNaN(Number(note))) noteToMidi(note);
        if (typeof bank === 'string') sounds.add(`${bank}_${typeof s === 'string' ? s : 'triangle'}`);
        else if (typeof s === 'string') sounds.add(s);
      }
      patterns.push({ line: item.line, pattern: item.pattern, sounds: [...sounds] });
    }
    const statementAt = (offset: number) => body.find(node => node.start <= offset && node.end >= offset);
    const visibleWidget = (widget: InlineStaffBand) => {
      const index = widgetStatements.get(widget.id);
      const node = index === undefined ? statementAt(widget.to) : body[index];
      if (node?.type === 'LabeledStatement' && (node.label.name.startsWith('_') || node.label.name.endsWith('_'))) return [];
      const line = node?.loc?.start.line ?? source.slice(0, widget.to).split('\n').length;
      return [{ ...widget, line }];
    };
    const inline = bands.flatMap(band => band.kind === 'inline' ? visibleWidget(band) : []);
    return {
      ok: true, patterns, bands: inline,
      punchCards: punchCards.flatMap(visibleWidget),
      locations: program.miniLocations ?? [], cps,
    };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const functionName = error instanceof ReferenceError ? raw.match(/^([\w$]+) is not defined$/)?.[1]
      : error instanceof TypeError ? raw.match(/\.([\w$]+) is not a function$/)?.[1] : undefined;
    if (functionName) return { ok: false, error: { line, kind: 'function', raw, functionName } };
    if (error instanceof SyntaxError && 'loc' in error) line = (error.loc as { line: number }).line;
    const position = error instanceof SyntaxError && 'pos' in error ? Number(error.pos) : undefined;
    const miniLine = raw.match(/^\[mini\] parse error at line (\d+)/);
    if (miniLine) line = Number(miniLine[1]);
    return { ok: false, error: { line, position, kind, raw } };
  }
}
