import {
  arrange, cat, choose, chooseCycles, every, fast, fastcat, freq, irand, n, note, noteToMidi, Pattern, pure,
  rand, rev, s, seq, sequence, silence, slow, slowcat, sound, stack, timeCat,
} from '@strudel/core';
import { h, m, mini, minify } from '@strudel/mini';
import { getWidgetID, registerWidgetType, transpiler } from '@strudel/transpiler';
import { parse } from 'acorn';
import { getMetadata, type PatternMetadata } from '../../vendor/strudel/metadata-parser.mjs';
import { collectLearningSliders, type LiveSlider } from '../learning-editor/slider-sources';
import { collectLearningVisuals, type VisualSource } from '../learning-editor/visual-sources';
import { runLearningExpressions, transpileLearningExpressions, type LearningPatternMethods } from './learning-expressions';
import { learningLiteralControls } from './learning-literal-controls';
import { createLearningRepl, defaultCps } from './learning-repl';
import { analyzeLearningNames } from './learning-names';
import { learningScope, prepareLearningTidal } from './learning-scope';
import { queryLearningEvents } from './learning-query';

type InlineStaffBand = { kind: 'inline'; id: string; to: number; pattern: Pattern };
type LargeStaffBand = { kind: 'large'; pattern: Pattern };
export type StaffBandSource = InlineStaffBand | LargeStaffBand;

let collectBand: ((pattern: Pattern, id?: string) => Pattern) | undefined;

registerWidgetType('_staff');
registerWidgetType('_pianoroll');

Pattern.prototype.staff = function () {
  collectBand?.(this);
  return this;
};

Pattern.prototype._staff = function (id) {
  return collectBand?.(this, id) ?? this.tag(id);
};

// Keep local bindings to pattern construction and transformation from the pinned packages.
const scope = {
  arrange, cat, choose, chooseCycles, every, fast, fastcat, freq, h, irand, m, mini, minify, n, note,
  pure, rand, rev, s, seq, sequence, silence, slow, slowcat, sound, stack, timeCat,
};
const scopeNames = Object.keys(scope);
const scopeValues = Object.values(scope);

function createStaffBandCollector(
  widgets: NonNullable<ReturnType<typeof transpiler>['widgets']>,
  collectWidgetLine: (id: string) => void = () => {},
) {
  const widgetPositions = new Map(widgets
    .filter(widget => ['_staff', '_pianoroll', '_punchcard'].includes(widget.type))
    .map(widget => [getWidgetID(widget), widget.to]));
  const inline = new Map<string, InlineStaffBand>();
  const punchCards = new Map<string, InlineStaffBand>();
  const large: LargeStaffBand[] = [];
  const labelled = new Map<string | symbol, Pattern>();

  function collectWidget(target: Map<string, InlineStaffBand>, pattern: Pattern, id: unknown) {
    if (typeof id !== 'string') return pattern;
    const line = pattern.tag(id);
    const to = widgetPositions.get(id);
    if (to !== undefined) {
      target.set(id, { kind: 'inline', id, to, pattern: line });
      collectWidgetLine(id);
    }
    return line;
  }

  const methods: LearningPatternMethods = {
    staff(pattern) {
      large.push({ kind: 'large', pattern });
      return pattern;
    },
    _staff: (pattern, id) => collectWidget(inline, pattern, id),
    _pianoroll: (pattern, id) => collectWidget(punchCards, pattern, id),
    _punchcard: (pattern, id) => collectWidget(punchCards, pattern, id),
    p(pattern, label) {
      if (typeof label !== 'string') throw new TypeError('Expected a pattern label.');
      if (label.startsWith('_') || label.endsWith('_')) return silence;
      labelled.set(label.includes('$') ? Symbol(label) : label, pattern);
      return pattern;
    },
  };

  function result(value: unknown) {
    const pattern = labelled.size ? stack(...labelled.values()) : value instanceof Pattern ? value : silence;
    const inlineInSourceOrder = [...inline.values()].sort((first, second) => first.to - second.to);
    return { pattern, bands: [...inlineInSourceOrder, ...large], punchCards: [...punchCards.values()] };
  }

  return { methods, result };
}

// The Tune supplies app-generated code with constrained tokens and runs synchronously.
export function evaluateStaffBandCode(source: string): { pattern: Pattern; bands: StaffBandSource[] } {
  const { output, widgets = [] } = transpiler(source);
  const { methods, result } = createStaffBandCollector(widgets);
  const previousCollector = collectBand;
  const previousLabel = Pattern.prototype.p;
  const previousPianoRoll = Pattern.prototype._pianoroll;
  collectBand = (pattern, id) => id === undefined ? methods.staff(pattern, id) : methods._staff(pattern, id);
  Pattern.prototype.p = function (label) { return methods.p(this, label); };
  Pattern.prototype._pianoroll = function (id) { return methods._pianoroll(this, id); };
  try {
    const run = Function(...scopeNames, `"use strict";\n{\n${output}\n}`);
    return result(run(...scopeValues));
  } finally {
    collectBand = previousCollector;
    if (previousPianoRoll) Pattern.prototype._pianoroll = previousPianoRoll;
    else delete Pattern.prototype._pianoroll;
    if (previousLabel) Pattern.prototype.p = previousLabel;
    else delete Pattern.prototype.p;
  }
}

export type LearningLine = { line: number; pattern: Pattern; sounds: string[] };
export type LearningEvaluation = {
  ok: true;
  patterns: LearningLine[];
  bands: (InlineStaffBand & { line: number })[];
  punchCards: (InlineStaffBand & { line: number })[];
  locations: [number, number][];
  visuals: (VisualSource & { line: number })[];
  sliders: LiveSlider[];
  cps: number;
  warnings?: LearningError[];
  metadata?: PatternMetadata;
};
export type LearningError = {
  line?: number;
  position?: number;
  end?: number;
  kind: 'syntax' | 'function' | 'pattern' | 'external' | 'density';
  raw: string;
  functionName?: string;
};
export type LearningResult = LearningEvaluation | { ok: false; error: LearningError };

export type LearningSoundBindings = {
  samples?: (...args: never[]) => unknown;
  aliasBank?: (...args: never[]) => unknown;
};
export type LearningClock = { getTime(): number };

type EvaluationLocation = { line?: number; kind: LearningError['kind'] };
class UnknownLearningName extends Error {
  constructor(readonly diagnostic: LearningError) { super(diagnostic.raw); }
}

const longestLearningSource = 32_000;
function metadataFields(source: string) {
  const metadata = getMetadata(source);
  return Object.keys(metadata).length ? { metadata } : {};
}

const emptyLearningEvaluation = (source: string, cps = defaultCps): LearningEvaluation => ({
  ok: true, patterns: [], bands: [], punchCards: [], locations: [], visuals: [], sliders: [], cps,
  ...metadataFields(source),
});

export function learningCodeAsyncReason(source: string): 'await' | 'tidal' | undefined {
  if (source.length > longestLearningSource || !source.trim()) return;
  try {
    const program = transpileLearningExpressions(source);
    if (program.needsAsync) return 'await';
    if (program.usesTidal) return 'tidal';
  } catch {
    // Syntax diagnostics still come from the synchronous evaluator.
  }
}

export function learningCodeNeedsAsync(source: string): boolean {
  return learningCodeAsyncReason(source) !== undefined;
}

export function evaluateLearningCode(source: string, soundBindings?: LearningSoundBindings, clock?: LearningClock): LearningResult {
  return evaluateLearningProgram(source, defaultCps, soundBindings, clock);
}

export function evaluateHelpPreview(source: string): LearningResult {
  // Standalone help examples were authored at 112 BPM unless they set their own tempo.
  return evaluateLearningProgram(source, 112 / 4 / 60);
}

function evaluateLearningProgram(
  source: string, initialCps: number, soundBindings?: LearningSoundBindings, clock?: LearningClock,
): LearningResult {
  const location: EvaluationLocation = { kind: 'syntax' };
  try {
    const execution = prepareLearningExecution(source, soundBindings, location, clock, initialCps);
    return execution ? execution.finish(execution.run(false)) : emptyLearningEvaluation(source, initialCps);
  } catch (error) {
    return failedLearningEvaluation(error, location);
  }
}

type LearningExecutionGuard = {
  run<Result>(evaluate: () => Result): Result;
  resume(): void;
  isCurrent?(): boolean;
};

export async function evaluateLearningCodeAsync(
  source: string, soundBindings?: LearningSoundBindings, clock?: LearningClock, guard?: LearningExecutionGuard,
): Promise<LearningResult> {
  const location: EvaluationLocation = { kind: 'syntax' };
  try {
    const execution = prepareLearningExecution(source, soundBindings, location, clock, defaultCps, guard);
    if (!execution) return emptyLearningEvaluation(source);
    if (execution.usesTidal) await prepareLearningTidal();
    if (guard?.isCurrent?.() === false) return emptyLearningEvaluation(source);
    if (!guard) return execution.finish(await execution.run(true));
    const value = await guard.run(() => execution.run(true));
    return guard.run(() => execution.finish(value));
  } catch (error) {
    return failedLearningEvaluation(error, location);
  }
}

function prepareLearningExecution(
  source: string,
  soundBindings: LearningSoundBindings | undefined,
  location: EvaluationLocation,
  clock: LearningClock | undefined,
  initialCps: number,
  guard?: LearningExecutionGuard,
) {
  if (!source.trim()) return;
  if (source.length > longestLearningSource) throw new Error('This program is too long to play in the editor.');
  const parsed = parse(source, { ecmaVersion: 2022, locations: true, ranges: true, allowAwaitOutsideFunction: true });
  if (!parsed.body.length) return;
  const { body } = parsed;
  const repl = createLearningRepl(() => clock?.getTime() ?? 0, initialCps);
  let statementIndex: number | undefined;
  const widgetStatements = new Map<string, number>();
  const bindings: Record<string, unknown> = { ...repl.bindings, slider: pure };
  if (soundBindings?.samples) bindings.samples = soundBindings.samples;
  if (soundBindings?.aliasBank) bindings.aliasBank = soundBindings.aliasBank;
  for (let id = 1; id <= 9; id++) {
    const name = `d${id}`;
    bindings[name] = (pattern: Pattern) => repl.label(pattern, name, location.line ?? 1, statementIndex);
  }
  const compiled = transpileLearningExpressions(source, undefined, Boolean(guard));
  const { error, unsupported, methods: checkedMethods } = analyzeLearningNames(parsed, source, { ...learningScope(), ...bindings }, compiled.retainedNames);
  if (error) throw new UnknownLearningName(error);
  const program = unsupported.size || checkedMethods.size
    ? transpileLearningExpressions(source, new Set(unsupported.keys()), Boolean(guard), new Set(checkedMethods.keys()))
    : compiled;
  const { sliderWithID, sliders } = collectLearningSliders(program.widgets ?? []);
  const visual = collectLearningVisuals(program.widgets ?? [], id => {
    if (statementIndex !== undefined) widgetStatements.set(id, statementIndex);
    return { to: statementIndex === undefined ? source.length : body[statementIndex]?.end ?? source.length, statement: statementIndex };
  });
  bindings.sliderWithID = sliderWithID;
  bindings.pianoroll = visual.pianoroll;
  location.kind = 'pattern';
  const { methods, result } = createStaffBandCollector(program.widgets ?? [], id => {
    if (statementIndex !== undefined) widgetStatements.set(id, statementIndex);
  });
  methods.p = (pattern, label) => repl.label(pattern, label, location.line ?? 1, statementIndex);
  methods.q = () => silence;
  methods.cpm = repl.patternCpm;

  function run(allowAsync: boolean) {
    return runLearningExpressions(program, bindings, (line, index) => {
      guard?.resume();
      location.line = line;
      statementIndex = index;
    }, { ...methods, ...visual.methods }, allowAsync, {
      guardContinuation: guard?.resume,
      missingMethod(position) {
        const diagnostic = checkedMethods.get(position);
        if (diagnostic) throw new UnknownLearningName(diagnostic);
        throw new TypeError('Unknown pattern method.');
      },
    });
  }

  function finish(value: unknown): LearningEvaluation {
    const { bands, punchCards } = result(value);
    const { cps } = repl;
    const lines = repl.resolve(value, location.line, statementIndex).sort((a, b) => a.line - b.line);
    const audibleStatements = new Set(lines.map(line => line.statementIndex));
    const patterns: LearningLine[] = [];
    const warnings = [...unsupported.values()].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    for (const item of lines) {
      location.line = item.line;
      // Check every literal in finite Mini Notation without querying its full playback period.
      const literals = learningLiteralControls(item.statementIndex === undefined ? undefined : body[item.statementIndex]);
      for (const note of literals.notes) noteToMidi(note);
      const sounds = new Set(literals.sounds);
      let limited = false;
      for (let cycle = 0; cycle < 2; cycle++) {
        const sample = queryLearningEvents(item.pattern, cycle, cycle + 1, { cps });
        limited ||= sample.limited;
        for (const event of sample.events) {
          if (typeof event.value !== 'object' || event.value === null) continue;
          const { note, s, bank } = event.value as Record<string, unknown>;
          if (typeof note === 'string' && Number.isNaN(Number(note))) noteToMidi(note);
          if (typeof bank === 'string') sounds.add(`${bank}_${typeof s === 'string' ? s : 'triangle'}`);
          else if (typeof s === 'string') sounds.add(s);
        }
      }
      if (limited) warnings.push({ kind: 'density', line: item.line, raw: 'This pattern is heavy for a phone.' });
      patterns.push({ line: item.line, pattern: item.pattern, sounds: [...sounds] });
    }
    const statementAt = (offset: number) => body.find(node => node.start <= offset && node.end >= offset);
    const visibleWidget = <T extends { id: string; to: number }>(widget: T) => {
      const index = widgetStatements.get(widget.id);
      const node = index === undefined ? statementAt(widget.to) : body[index];
      if (index !== undefined && repl.labelStatements.has(index) && !audibleStatements.has(index)) return [];
      const line = node?.loc?.start.line ?? source.slice(0, widget.to).split('\n').length;
      return [{ ...widget, line }];
    };
    const inline = bands.flatMap(band => band.kind === 'inline' ? visibleWidget(band) : []);
    return {
      ok: true, patterns, bands: inline,
      ...metadataFields(source),
      punchCards: punchCards.flatMap(visibleWidget),
      visuals: [...visual.visuals.values()].flatMap(visibleWidget), sliders: [...sliders.values()],
      locations: program.miniLocations ?? [], cps,
      ...(warnings.length ? { warnings } : {}),
    };
  }

  return { run, finish, usesTidal: program.usesTidal };
}

function failedLearningEvaluation(error: unknown, { kind, line }: EvaluationLocation): LearningResult {
  if (error instanceof UnknownLearningName) return { ok: false, error: error.diagnostic };
  const raw = error instanceof Error ? error.message : String(error);
  if (error instanceof SyntaxError && 'loc' in error) line = (error.loc as { line: number }).line;
  const position = error instanceof SyntaxError && 'pos' in error ? Number(error.pos) : undefined;
  const miniLine = raw.match(/^\[mini\] parse error at line (\d+)/);
  if (miniLine) line = Number(miniLine[1]);
  return { ok: false, error: { line, position, kind, raw } };
}
