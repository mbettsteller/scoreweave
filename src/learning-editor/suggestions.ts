import { ChangeSet, type Line, type Text } from '@codemirror/state';
import type { LearningEvaluation } from '../staff-band/strudel';
import { evaluateLearningDraft } from './learning-draft';
import { defaultEditorOrbit, editorLogicalOrbit, editorOrbitCount } from './audio-output';
import { appendLineChange, parseLine, type LineBlock, type NumberField, type TextChange } from './line-vocabulary';
import { miniSoundRanges } from './mini-sounds';
import { lowestMelodyPitch, playedEvents, playedLineEvents, type PlayedEvent } from './played-events';
import { editorDrumName } from './sound-names';

const pitchClasses = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
const bassPhraseCycles = 16;

export function bassSuggestion(result: LearningEvaluation, preferredLine?: number) {
  const preferred = result.patterns.find(({ line }) => line === preferredLine);
  const candidates = preferred ? [preferred, ...result.patterns.filter(line => line !== preferred)] : result.patterns;
  let pattern = 'c2';
  for (const candidate of candidates) {
    let cycles = bassPhraseCycles * 2;
    let events;
    try {
      events = playedLineEvents(candidate, result.cps, cycles);
    } catch {
      // The editor validated the first two cycles. Later callback changes
      // can make an otherwise playable line unsuitable for a longer preview.
      cycles = 2;
      events = playedLineEvents(candidate, result.cps, cycles);
    }
    if (!events.some(({ pitch }) => pitch !== undefined && pitch >= lowestMelodyPitch)) continue;

    const notes = Array<string>(cycles).fill('~');
    for (const { onset, pitch } of events) {
      const cycle = Math.floor(onset);
      if (pitch === undefined || notes[cycle] !== '~') continue;
      const pitchClass = ((Math.round(pitch) % 12) + 12) % 12;
      notes[cycle] = `${pitchClasses[pitchClass]}2`;
    }
    // Keep the shortest phrase that repeats throughout the lookahead. For
    // irregular or longer melodies, take the first sixteen cycles.
    const period = notes.findIndex((_, index) => index > 0 && index < bassPhraseCycles
      && notes.every((note, cycle) => note === notes[cycle % index]));
    const phrase = notes.slice(0, period > 0 ? period : bassPhraseCycles);
    pattern = phrase.length === 1 ? phrase[0] : `<${phrase.join(' ')}>`;
    break;
  }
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

function isKick(name: string | undefined) {
  return name === 'bd' || name === 'sbd' || name === 'kick';
}

function splitDrums(pattern: string) {
  const source = JSON.stringify(pattern);
  let atoms: ReturnType<typeof miniSoundRanges>;
  try {
    atoms = miniSoundRanges(source);
  } catch {
    return;
  }
  const isKickAtom = (atom: (typeof atoms)[number]) => isKick(editorDrumName(atom.sound));
  if (!atoms.some(isKickAtom)) return;
  if (atoms.every(isKickAtom)) return { kick: pattern };
  // Simple parallel parts can drop an entirely silent branch. For nested
  // patterns keep all structure, timing operators and random branch seeds.
  const simple = /^[a-z0-9~:*!+,\s-]+$/i.test(pattern);
  function mask(removeKick: boolean) {
    let masked = source;
    for (const { from, to } of atoms.filter(atom => isKickAtom(atom) === removeKick).reverse()) {
      masked = masked.slice(0, from) + '~' + masked.slice(to);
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
    const bank = block.bank ? line.text.slice(block.bank.from, block.bank.to) : '';
    changes.push({ from: line.to, to: line.to, insert: `\n$: s(${JSON.stringify(parts.rest)})${bank}${chain}` });
  }
  return { kind: 'ducking', changes, drumSplit: parts.rest ? true : undefined };
}

function plansForLine(doc: Text, result: LearningEvaluation, line: Line, block: ReturnType<typeof parseLine>, events: PlayedEvent[]): SuggestionPlan[] {
  const lineEvents = events.filter(event => event.line === line.number);
  if (lineEvents.some(event => event.drum)) {
    const kicks = lineEvents.filter(event => isKick(event.drumName));
    const offbeats = kicks.length > 0 && kicks.every(event => Number.isInteger(event.onset * 4));
    const pattern = offbeats ? '[~ hh]*4' : 'hh*8';
    const suggestions: SuggestionPlan[] = [{ kind: 'hiHats', changes: [appendLineChange(doc, `$: s("${pattern}")`)] }];
    const ducking = kicks.length && block?.kind === 'drum' && duckingSuggestion(doc, line, block, events);
    if (ducking) suggestions.push(ducking);
    return suggestions;
  }
  if (block?.kind !== 'melody' || !lineEvents.some(event => event.pitch !== undefined)) return [];
  const transpose = block.numbers.find(field => field.role === 'transpose')?.value ?? 0;
  return [
    { kind: 'bass', changes: [appendLineChange(doc, bassSuggestion(result, line.number))] },
    { kind: 'transposition', changes: numberChanges(line, block, { transpose: transpose + 1 }) },
  ];
}

function drumAttacks(events: PlayedEvent[]) {
  return events.map(event => JSON.stringify([event.sound, event.value.n, event.onset, event.duration])).sort();
}

export function suggestionsForLine(doc: Text, result: LearningEvaluation, line: Line, block: ReturnType<typeof parseLine>): Suggestion[] {
  const events = playedEvents(result);
  return plansForLine(doc, result, line, block, events).flatMap(plan => {
    const changes = ChangeSet.of(plan.changes, doc.length);
    if (changes.empty) return [];
    const audition = evaluateLearningDraft(changes.apply(doc).toString());
    if (!audition?.ok) return [];
    if (plan.drumSplit) {
      const original = drumAttacks(events.filter(event => event.line === line.number));
      const split = playedEvents(audition).filter(event => event.line === line.number || event.line === line.number + 1);
      if (split.some(event => (event.line === line.number) !== isKick(event.drumName))) return [];
      const revised = drumAttacks(split);
      if (original.length !== revised.length || original.some((attack, index) => attack !== revised[index])) return [];
    }
    return [{ kind: plan.kind, changes, audition }];
  });
}
