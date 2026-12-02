import { ChangeSet, type Line, type Text } from '@codemirror/state';
import { mini2ast } from '@strudel/mini';
import { evaluateLearningCode, type LearningEvaluation } from '../staff-band/strudel';
import { defaultEditorOrbit, editorLogicalOrbit, editorOrbitCount } from './audio-output';
import { appendLineChange, parseLine, type LineBlock, type NumberField, type TextChange } from './line-vocabulary';
import { playedEvents, type PlayedEvent } from './played-events';

const pitchClasses = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];

export function bassSuggestion(result: LearningEvaluation, preferredLine?: number) {
  return bassLine(result, playedEvents(result), preferredLine);
}

function bassLine(result: LearningEvaluation, events: PlayedEvent[], preferredLine?: number) {
  const pitches = events.flatMap(event => event.pitch === undefined ? [] : [{ ...event, pitch: event.pitch }]);
  const melodies = new Set(pitches.filter(({ line, pitch }) => pitch >= 48 || result.bands.some(band => band.line === line))
    .map(event => event.line));
  const melody = preferredLine !== undefined && melodies.has(preferredLine) ? preferredLine : melodies.values().next().value;
  const notes = [0, 1].map(cycle => {
    const attack = pitches.find(event => event.line === melody && Math.floor(event.onset) === cycle);
    if (!attack) return '~';
    const pitchClass = ((Math.round(attack.pitch) % 12) + 12) % 12;
    return `${pitchClasses[pitchClass]}2`;
  });
  const pattern = melody === undefined ? 'c2' : notes[0] === notes[1] ? notes[0] : `<${notes.join(' ')}>`;
  return `$: note("${pattern}").s("triangle")`;
}

export type SuggestionKind = 'bass' | 'transposition' | 'hiHats' | 'ducking';
type SuggestionPlan = { kind: SuggestionKind; changes: TextChange[]; drumSplit?: true };
export type Suggestion = { kind: SuggestionKind; changes: ChangeSet; audition: LearningEvaluation };

type Control = Exclude<NumberField['role'], 'mult' | 'other'>;

function numberChanges(line: Line, block: LineBlock, controls: Partial<Record<Control, number>>): TextChange[] {
  const changes: TextChange[] = [];
  let insert = '';
  for (const [role, value] of Object.entries(controls)) {
    const field = block.numbers.find(field => field.role === role);
    if (!field) insert += `.${role}(${value})`;
    else if (field.value !== value) changes.push({ from: line.from + field.from, to: line.from + field.to, insert: String(value) });
  }
  const at = line.from + (block.staff?.from ?? block.end);
  if (insert) changes.push({ from: at, to: at, insert });
  return changes;
}

type MiniNode =
  | { type_: 'atom'; source_: string; location_: { start: { offset: number }; end: { offset: number } } }
  | { type_: 'element'; source_: MiniNode; options_: { ops: { type_: string }[] } }
  | { type_: 'pattern'; source_: MiniNode[] };

type MiniAtom = Extract<MiniNode, { type_: 'atom' }>;

function soundAtoms(node: MiniNode): MiniAtom[] {
  if (node.type_ === 'atom') return [node];
  if (node.type_ === 'pattern') return node.source_.flatMap(soundAtoms);
  // The range operator generates values that aren't present as sound atoms.
  if (node.options_.ops.some(op => op.type_ === 'range')) throw new Error('Cannot split a range of sounds');
  return soundAtoms(node.source_);
}

function splitDrums(pattern: string) {
  const source = JSON.stringify(pattern);
  let atoms: MiniAtom[];
  try {
    atoms = soundAtoms(mini2ast(source) as MiniNode).filter(atom => !['~', '-'].includes(atom.source_));
  } catch {
    return;
  }
  const isKick = (atom: MiniAtom) => atom.source_.toLowerCase() === 'bd';
  if (!atoms.some(isKick)) return;
  if (atoms.every(isKick)) return { kick: pattern };
  // Simple parallel parts can drop an entirely silent branch. For nested
  // patterns keep all structure, timing operators and random branch seeds.
  const simple = /^[a-z0-9~:*!+,\s-]+$/i.test(pattern);
  function mask(removeKick: boolean) {
    let masked = source;
    for (const atom of atoms.filter(atom => isKick(atom) === removeKick).reverse()) {
      const { start, end } = atom.location_;
      const original = source.slice(start.offset, end.offset);
      masked = masked.slice(0, start.offset) + original.replace(atom.source_, '~') + masked.slice(end.offset);
    }
    const mini = JSON.parse(masked) as string;
    return simple ? mini.split(',').filter(part => /[a-z]/i.test(part)).map(part => part.trim()).join(', ') : mini;
  }
  return { kick: mask(false), rest: mask(true) };
}

function duckingSuggestion(doc: Text, line: Line, block: LineBlock, events: PlayedEvent[]): SuggestionPlan | undefined {
  const parts = splitDrums(block.pattern.value);
  if (!parts) return;
  const pitchedLines = new Set(events.filter(event => event.pitch !== undefined).map(event => event.line));
  const melody = [...pitchedLines].flatMap(number => {
    const source = doc.line(number);
    const block = parseLine(source.text);
    return block?.kind === 'melody' ? [{ source, block }] : [];
  })[0];
  if (!melody) return;

  const used = new Set([defaultEditorOrbit]);
  for (const { value } of events) {
    used.add(editorLogicalOrbit(value.orbit));
    if (value.duckorbit !== undefined) for (const orbit of [value.duckorbit].flat()) used.add(editorLogicalOrbit(orbit));
  }
  const orbit = Array.from({ length: editorOrbitCount }, (_, index) => (index + 2) % editorOrbitCount)
    .find(index => !used.has(index));
  if (orbit === undefined) return;
  const controls = { duckorbit: orbit, duckattack: 0.2, duckdepth: 1 };
  const changes = [...numberChanges(melody.source, melody.block, { orbit }), ...numberChanges(line, block, controls)];
  if (parts.rest) {
    changes.push({ from: line.from + block.pattern.from, to: line.from + block.pattern.to, insert: JSON.stringify(parts.kick).slice(1, -1) });
    const chain = block.numbers.filter(field => field.role !== 'mult' && field.role !== 'other' && !Object.hasOwn(controls, field.role))
      .map(field => `.${field.role}(${field.value})`).join('');
    changes.push({ from: line.to, to: line.to, insert: `\n$: s(${JSON.stringify(parts.rest)})${chain}` });
  }
  return { kind: 'ducking', changes, drumSplit: parts.rest ? true : undefined };
}

function plansForLine(doc: Text, result: LearningEvaluation, line: Line, block: LineBlock, events: PlayedEvent[]): SuggestionPlan[] {
  const lineEvents = events.filter(event => event.line === line.number);
  if (block.kind === 'drum' && lineEvents.some(event => event.drum)) {
    const kicks = lineEvents.filter(event => event.sound === 'bd');
    const offbeats = kicks.length > 0 && kicks.every(event => Number.isInteger(event.onset * 4));
    const pattern = offbeats ? '[~ hh]*4' : 'hh*8';
    const suggestions: SuggestionPlan[] = [{ kind: 'hiHats', changes: [appendLineChange(doc, `$: s("${pattern}")`)] }];
    const ducking = kicks.length && duckingSuggestion(doc, line, block, events);
    if (ducking) suggestions.push(ducking);
    return suggestions;
  }
  if (block.kind !== 'melody' || !lineEvents.some(event => event.pitch !== undefined)) return [];
  const transpose = block.numbers.find(field => field.role === 'transpose')?.value ?? 0;
  return [
    { kind: 'bass', changes: [appendLineChange(doc, bassLine(result, events, line.number))] },
    { kind: 'transposition', changes: numberChanges(line, block, { transpose: transpose + 1 }) },
  ];
}

function drumAttacks(events: PlayedEvent[]) {
  return events.map(event => JSON.stringify([event.sound, event.value.n, event.onset, event.duration])).sort();
}

export function suggestionsForLine(doc: Text, result: LearningEvaluation, line: Line, block: LineBlock): Suggestion[] {
  if (block.kind !== 'melody' && block.kind !== 'drum') return [];
  const events = playedEvents(result);
  return plansForLine(doc, result, line, block, events).flatMap(plan => {
    const changes = ChangeSet.of(plan.changes, doc.length);
    if (changes.empty) return [];
    const audition = evaluateLearningCode(changes.apply(doc).toString());
    if (!audition.ok) return [];
    if (plan.drumSplit) {
      const original = drumAttacks(events.filter(event => event.line === line.number));
      const split = playedEvents(audition).filter(event => event.line === line.number || event.line === line.number + 1);
      if (split.some(event => (event.line === line.number) !== (event.sound === 'bd'))) return [];
      const revised = drumAttacks(split);
      if (original.length !== revised.length || original.some((attack, index) => attack !== revised[index])) return [];
    }
    return [{ kind: plan.kind, changes, audition }];
  });
}
