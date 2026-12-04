import { ChangeSet, type Text } from '@codemirror/state';
import { parse, type Expression } from 'acorn';
import type { LearningEvaluation } from '../staff-band/strudel';
import { evaluateLearningDraft } from './learning-draft';
import { appendLineChange, blockTemplates, type TextChange } from './line-vocabulary';
import { miniSoundRanges } from './mini-sounds';
import { hasFreeTask, hatAttacks, missionScore, type Mission, type MissionScore } from './mission-path';
import { pairMissions } from './mission-pairs';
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

function* soundLiterals(node: Expression): Generator<{ start: number; end: number; value: string }> {
  if (node.type === 'CallExpression') {
    const { callee, arguments: args } = node;
    const name = callee.type === 'Identifier' ? callee.name
      : callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier' ? callee.property.name : '';
    if (name === 's' || name === 'sound') {
      for (const arg of args) {
        if (arg.type === 'Literal' && typeof arg.value === 'string') yield { start: arg.start, end: arg.end, value: arg.value };
      }
    }
    if (callee.type === 'MemberExpression' && callee.object.type !== 'Super') yield* soundLiterals(callee.object);
    for (const arg of args) if (arg.type !== 'SpreadElement') yield* soundLiterals(arg);
  } else if (node.type === 'ArrayExpression') {
    for (const item of node.elements) if (item && item.type !== 'SpreadElement') yield* soundLiterals(item);
  } else if (node.type === 'ArrowFunctionExpression' && node.body.type !== 'BlockStatement') {
    yield* soundLiterals(node.body);
  } else if (node.type === 'ConditionalExpression') {
    yield* soundLiterals(node.consequent);
    yield* soundLiterals(node.alternate);
  }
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
  const hatLines = new Set(score.events.filter(event => event.drumName === 'hh').map(event => event.line));
  const otherAttacks = (events: MissionScore['events']) => events.filter(event => event.drumName !== 'hh')
    .map(event => JSON.stringify([event.line, event.onset, event.duration, event.value])).sort().join('\n');
  const unchanged = otherAttacks(score.events);
  function meetsGoal(change: TextChange | TextChange[]) {
    const source = ChangeSet.of(change, doc.length).apply(doc).toString();
    const revised = evaluateLearningDraft(source);
    if (!revised?.ok) return false;
    const next = missionScore(revised);
    return hatAttacks(next) === goal && otherAttacks(next.events) === unchanged;
  }

  const expressions = sourceExpressions(doc);
  const hats: (TextChange & { token: string; index: string; repeats: string })[] = [];
  const example = appendLineChange(doc, `$: s("${hatPattern(goal)}")`);
  for (const number of hatLines) {
    const target = expressions.get(number);
    if (!target) continue;
    for (const literal of soundLiterals(target.expression)) {
      const quoted = JSON.stringify(literal.value);
      const raw = doc.sliceString(target.offset + literal.start + 1, target.offset + literal.end - 1);
      if (raw !== quoted.slice(1, -1)) continue;
      try {
        for (const { sound, from, to } of miniSoundRanges(quoted)) {
          if (sound.toLowerCase() !== 'hh') continue;
          const [, index = '', repeats = ''] = /^(?::(\d+))?([*!]\d+(?:\.\d+)?)?/.exec(quoted.slice(to))!;
          hats.push({ ...changeAt(target, literal.start + from, literal.start + to, '~'),
            token: sound, index: index ? `:${index}` : '', repeats });
        }
      } catch {
        // Generated ranges have no individual literal sound tokens to edit.
      }
    }
  }
  if (hats.length === 1) {
    const [{ from, to, token, index, repeats }] = hats;
    const change = { from, to: to + index.length + repeats.length, insert: hatPattern(goal, `${token}${index}`) };
    if (meetsGoal(change)) return change;
  }
  // Keep the hierarchy and timing of nested Mini Notation. Replacing just
  // its hats with rests preserves the other sounds' onsets and durations.
  const masked = [...hats.map(({ from, to, insert }) => ({ from, to, insert })), example];
  if (hats.length && meetsGoal(masked)) return masked;

  for (const number of hatLines) {
    const target = expressions.get(number);
    if (!target) continue;
    if (score.events.every(event => event.line !== number || event.drumName === 'hh')) {
      const change = addControl(target, `.fast(${goal}/${current})`);
      if (meetsGoal(change)) return change;
    }
  }

  // When hats share a more complicated line, fill in between the existing
  // strikes instead of speeding up the other drums on that line.
  const missing = goal - current;
  if (current && missing > 0) {
    const change = appendLineChange(doc, `$: s("${hatPattern(missing)}").late(1/${goal * 2 + 1})`);
    if (meetsGoal(change)) return change;
  }
  return example;
}

function hatPattern(attacks: number, sound = 'hh') {
  const count = (perCycle: number) => perCycle ? `${sound}*${perCycle}` : '~';
  const a = count(Math.ceil(attacks / 2));
  const b = count(Math.floor(attacks / 2));
  return a === b ? a : `<${a} ${b}>`;
}

export function missionSolution(mission: Mission, doc: Text, result: LearningEvaluation, score: MissionScore, hatGoal = 32) {
  if (mission === 'drums') return appendLineChange(doc, blockTemplates.drum);
  if (mission === 'hats') return hatsSolution(doc, score, hatGoal);
  if (hasFreeTask(mission)) return pairMissions[mission].solution(doc, result, score);
  if (mission === 'bass') return appendLineChange(doc, bassSuggestion(result, score.lead));
  return melodySolution(mission, doc, score);
}
