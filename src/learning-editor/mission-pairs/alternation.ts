import type { Text } from '@codemirror/state';
import { parse, type Expression, type Super } from 'acorn';
import type { MissionScore, PairMission } from '../mission-path';
import { lowestMelodyPitch, type PlayedEvent } from '../played-events';
import type { TextChange } from '../line-vocabulary';
import type { MissionDefinition } from './definition';

// Missions 9 and 10: alternation with <> and speed with .fast/.slow.
// Both are checked on the played events only, never on the source text.

const tolerance = 1e-4;
const windowCycles = 2; // playedEvents looks at the first two cycles

function byLine(events: readonly PlayedEvent[]) {
  const lines = new Map<number, PlayedEvent[]>();
  for (const event of events) lines.set(event.line, [...(lines.get(event.line) ?? []), event]);
  return [...lines.values()];
}

// The bass of Mission 6 alternates in its example, so it cannot show that <> was learned.
const isBass = (events: readonly PlayedEvent[]) =>
  events.every(event => event.pitch !== undefined && event.pitch < lowestMelodyPitch);

function cycleSignature(events: readonly PlayedEvent[], cycle: number) {
  return JSON.stringify(events
    .filter(event => event.onset >= cycle - tolerance && event.onset < cycle + 1 - tolerance)
    .map(event => [Math.round((event.onset - cycle) * 1e4), event.sound, event.pitch ?? null])
    .sort());
}

/** Which lines (other than a bass) play differently in the second cycle, as "line number, drum or tone". */
function alternatingLines(score: MissionScore) {
  return byLine(score.events)
    .filter(events => !isBass(events) && cycleSignature(events, 0) !== cycleSignature(events, 1))
    .map(events => `${events[0].line}:${events.every(event => event.drum)}`);
}

/**
 * Some alternating part is not one that the opening already had. The opening
 * melody may be edited, even flattened, by earlier Missions, so a part counts
 * as the opening's own when it sits on the same line and is of the same kind.
 */
function newAlternation(score: MissionScore, opening: MissionScore) {
  const before = new Set(alternatingLines(opening));
  return alternatingLines(score).some(part => !before.has(part));
}

type Attack = { onset: number; key: string };

/** One entry per onset: what sounds there, so chords stay one attack. */
function attacks(events: readonly PlayedEvent[]): Attack[] {
  const at = new Map<number, string[]>();
  for (const event of events) {
    const onset = Math.round(event.onset * 1e6) / 1e6;
    at.set(onset, [...(at.get(onset) ?? []), String(event.pitch ?? event.sound)]);
  }
  return [...at].sort(([a], [b]) => a - b).map(([onset, keys]) => ({ onset, key: keys.sort().join('+') }));
}

function lineAttacks(score: MissionScore) {
  return byLine(score.events).map(events => ({ line: events[0].line, attacks: attacks(events) }));
}

/**
 * One part plays the same notes in the same rhythm shape as at the opening,
 * only all gaps scaled by one factor other than 1. A few changed notes (an
 * earlier Mission) are allowed; added or removed notes are not.
 */
function scaled(now: Attack[], before: Attack[]) {
  if (now.length < 3 || before.length < 2) return false;
  const gaps = before.map((attack, index) => (before[(index + 1) % before.length].onset
    + (index + 1 === before.length ? windowCycles : 0)) - attack.onset);
  const allowed = Math.max(1, Math.floor(now.length / 4));
  return before.some((_, phase) => {
    const scale = (now[1].onset - now[0].onset) / gaps[phase];
    if (Math.abs(scale - 1) < 1e-3) return false;
    let wrong = 0;
    for (let index = 0; index < now.length; index++) {
      const original = (phase + index) % before.length;
      if (now[index].key !== before[original].key && ++wrong > allowed) return false;
      const next = now[index + 1];
      if (next && Math.abs(next.onset - now[index].onset - scale * gaps[original]) > tolerance) return false;
    }
    return true;
  });
}

/** Any part may be sped up or slowed down, compared with the opening part on its line (or any opening part). */
function speedChanged(score: MissionScore, opening: MissionScore) {
  const before = lineAttacks(opening);
  return lineAttacks(score).some(now => {
    const same = before.filter(part => part.line === now.line);
    return (same.length ? same : before).some(part => scaled(now.attacks, part.attacks));
  });
}

// Not imported from line-vocabulary: that module reaches mission-path, and this one is part of it.
function appendLine(doc: Text, line: string): TextChange {
  return { from: doc.length, to: doc.length, insert: `${doc.line(doc.lines).length ? '\n' : ''}${line}` };
}

const fastMelody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba").fast(2)._staff()';

type SourceExpression = { offset: number; expression: Expression };

function statementAtLine(doc: Text, line: number): SourceExpression | undefined {
  try {
    for (const statement of parse(doc.toString(), { ecmaVersion: 2022 }).body) {
      const entry = statement.type === 'LabeledStatement' ? statement.body : statement;
      if (entry.type === 'ExpressionStatement' && doc.lineAt(statement.start).number === line) {
        return { offset: 0, expression: entry.expression };
      }
    }
  } catch {
    // An unfinished draft has no safe place to edit: the caller appends a line.
  }
}

function controlEnd({ expression }: SourceExpression) {
  // Put the control before a trailing Staff Band widget so the staff still shows.
  let node: Expression | Super = expression;
  while (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed
    && node.callee.property.type === 'Identifier') {
    if (node.callee.property.name === '_staff' || node.callee.property.name === '_pianoroll') return node.callee.object.end;
    node = node.callee.object;
  }
  return expression.end;
}

function speedSolution(doc: Text, score: MissionScore): TextChange {
  const target = score.lead === undefined ? undefined : statementAtLine(doc, score.lead);
  if (!target) return appendLine(doc, fastMelody);
  const at = controlEnd(target);
  return { from: at, to: at, insert: '.fast(2)' };
}

export const alternationMissions: Record<Extract<PairMission, 'alternate' | 'speed'>, MissionDefinition> = {
  // A part beyond the opening changes from cycle to cycle.
  alternate: {
    check: newAlternation,
    solution: doc => appendLine(doc, '$: s("bd <sd hh>")'),
  },
  speed: {
    check: speedChanged,
    solution: (doc, _result, score) => speedSolution(doc, score),
  },
};
