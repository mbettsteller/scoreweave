import { Text } from '@codemirror/state';
import { parse, type Expression } from 'acorn';
import { evaluateLearningCode, type LearningEvaluation } from '../staff-band/strudel';
import { appendLineChange, blockTemplates, type TextChange } from './line-vocabulary';
import { hatAttacks, missionScore, type Mission, type MissionScore } from './mission-path';
import { bassSuggestion } from './suggestions';

type SourceExpression = { offset: number; expression: Expression };

function sourceExpressions(doc: Text) {
  const expressions = new Map<number, SourceExpression>();
  function collect(source: string, offset: number) {
    const { body } = parse(source, { ecmaVersion: 2022 });
    for (const statement of body) {
      const entry = statement.type === 'LabeledStatement' ? statement.body : statement;
      if (entry.type === 'ExpressionStatement') {
        expressions.set(doc.lineAt(offset + statement.start).number, { offset, expression: entry.expression });
      }
    }
  }
  try {
    collect(doc.toString(), 0);
  } catch {
    // While code is unfinished, preserve the other complete expressions.
    for (let number = 1; number <= doc.lines; number++) {
      const line = doc.line(number);
      try { collect(line.text, line.from); } catch { /* Leave unfinished lines in place. */ }
    }
  }
  return expressions;
}

function findCall(expression: Expression, ...names: string[]) {
  while (expression.type === 'CallExpression') {
    const { callee } = expression;
    if (callee.type === 'Identifier' && names.includes(callee.name)) return expression;
    if (callee.type !== 'MemberExpression' || callee.object.type === 'Super') return;
    if (!callee.computed && callee.property.type === 'Identifier' && names.includes(callee.property.name)) return expression;
    expression = callee.object;
  }
}

function changeAt({ offset }: SourceExpression, from: number, to: number, insert: string): TextChange {
  return { from: offset + from, to: offset + to, insert };
}

function addControl(target: SourceExpression, insert: string) {
  const { expression } = target;
  const widget = findCall(expression, '_staff', '_pianoroll');
  const at = widget === expression && widget.callee.type === 'MemberExpression' ? widget.callee.object.end : expression.end;
  return changeAt(target, at, at, insert);
}

function melodySolution(mission: 'pitch' | 'sound' | 'reverb', doc: Text, score: MissionScore) {
  const expressions = sourceExpressions(doc);
  const lead = (score.lead === undefined ? undefined : expressions.get(score.lead))
    ?? [...expressions.values()].find(({ expression }) => findCall(expression, 'note'));
  if (mission === 'pitch') {
    if (!lead) return appendLineChange(doc, blockTemplates.melody.replace('e4', 'f4'));
    const note = findCall(lead.expression, 'note')?.arguments[0];
    if (note?.type === 'Literal' && typeof note.value === 'string') {
      const token = /(?<![\w#-])(?:e4|64)(?![\w#.])/i.exec(doc.sliceString(lead.offset + note.start + 1, lead.offset + note.end - 1));
      if (token) {
        const from = note.start + 1 + token.index;
        return changeAt(lead, from, from + token[0].length, token[0] === '64' ? '65' : 'f4');
      }
    }
    return addControl(lead, '.transpose(1)');
  }

  const control = mission === 'sound' ? '.s("piano")' : '.room(0.5)';
  if (!lead) {
    const melody = mission === 'sound' ? blockTemplates.melody.replace('marimba', 'piano')
      : blockTemplates.melody.replace('._staff()', `${control}._staff()`);
    return appendLineChange(doc, melody);
  }
  const argument = (mission === 'sound' ? findCall(lead.expression, 's', 'sound') : findCall(lead.expression, 'room'))?.arguments[0];
  if (argument) return changeAt(lead, argument.start, argument.end, mission === 'sound' ? '"piano"' : '0.5');
  return addControl(lead, control);
}

function hatsSolution(doc: Text, score: MissionScore, goal: number) {
  const current = hatAttacks(score);
  const hatLines = new Set(score.events.filter(event => event.sound === 'hh').map(event => event.line));
  const otherAttacks = (events: MissionScore['events']) => events.filter(event => event.sound !== 'hh')
    .map(event => JSON.stringify([event.line, event.onset, event.duration, event.sound, event.pitch])).sort().join('\n');
  const unchanged = otherAttacks(score.events);
  function meetsGoal(change: TextChange) {
    const source = doc.replace(change.from, change.to, Text.of(change.insert.split('\n'))).toString();
    const revised = evaluateLearningCode(source);
    if (!revised.ok) return false;
    const next = missionScore(revised);
    return hatAttacks(next) === goal && otherAttacks(next.events) === unchanged;
  }

  const expressions = sourceExpressions(doc);
  for (const number of hatLines) {
    const target = expressions.get(number);
    if (!target) continue;
    const sound = findCall(target.expression, 's', 'sound')?.arguments[0];
    if (sound?.type === 'Literal' && typeof sound.value === 'string') {
      const token = /\b(hh(?::\d+)?)[*!](\d+(?:\.\d+)?)/i.exec(doc.sliceString(target.offset + sound.start + 1, target.offset + sound.end - 1));
      if (token) {
        const from = sound.start + 1 + token.index;
        const change = changeAt(target, from, from + token[0].length, `${token[1]}*${Number(token[2]) * goal / current}`);
        if (meetsGoal(change)) return change;
      }
    }
    if (score.events.every(event => event.line !== number || event.sound === 'hh')) {
      const change = addControl(target, `.fast(${goal}/${current})`);
      if (meetsGoal(change)) return change;
    }
  }

  // When hats share a more complicated line, fill in between the existing
  // strikes instead of speeding up the other drums on that line.
  const missing = goal - current;
  if (current && missing > 0) {
    const change = appendLineChange(doc, `${hatLine(missing)}.late(1/${goal * 2 + 1})`);
    if (meetsGoal(change)) return change;
  }
  return appendLineChange(doc, hatLine(goal));
}

function hatLine(attacks: number) {
  const count = (perCycle: number) => perCycle ? `hh*${perCycle}` : '~';
  const a = count(Math.ceil(attacks / 2));
  const b = count(Math.floor(attacks / 2));
  return `$: s("${a === b ? a : `<${a} ${b}>`}")`;
}

export function missionSolution(mission: Mission, doc: Text, result: LearningEvaluation, score: MissionScore, hatGoal = 32) {
  if (mission === 'drums') return appendLineChange(doc, blockTemplates.drum);
  if (mission === 'hats') return hatsSolution(doc, score, hatGoal);
  if (mission === 'bass') return appendLineChange(doc, bassSuggestion(result, score.lead));
  return melodySolution(mission, doc, score);
}
