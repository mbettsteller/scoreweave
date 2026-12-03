import type { AnyNode, Expression, Super } from 'acorn';
import { mini2ast } from '@strudel/mini';

type MiniNode = { source_: string | MiniNode | MiniNode[] };

function atomValues(node: MiniNode): string[] {
  const { source_ } = node;
  if (typeof source_ === 'string') return ['~', '-'].includes(source_) ? [] : [source_];
  return Array.isArray(source_) ? source_.flatMap(atomValues) : atomValues(source_);
}

// Inspect direct literal controls so a later cycle can be diagnosed without querying
// the whole pattern. Computed controls are read from the pattern's actual events.
export function learningLiteralControls(node: AnyNode | undefined) {
  const notes = new Set<string>();
  const sounds = new Set<string>();
  if (node?.type === 'LabeledStatement') node = node.body;
  if (node?.type === 'ExpressionStatement') node = node.expression;

  let noteFound = false;
  let soundFound = false;
  let banked = false;
  while (node?.type === 'CallExpression') {
    const callee: Expression | Super = node.callee;
    const receiver: Expression | Super | undefined =
      callee.type === 'MemberExpression' && !callee.computed ? callee.object : undefined;
    const name = callee.type === 'Identifier' ? callee.name
      : callee.type === 'MemberExpression' && receiver && callee.property.type === 'Identifier' ? callee.property.name
        : undefined;
    const argument = node.arguments[0] ?? receiver;
    const note = name === 'note' && !noteFound;
    const sound = (name === 's' || name === 'sound') && !soundFound;
    if ((note || sound) && argument?.type === 'Literal' && typeof argument.value === 'string') {
      const values = atomValues(mini2ast(JSON.stringify(argument.value)) as MiniNode);
      for (const value of values) {
        if (Number.isNaN(Number(value))) (note ? notes : sounds).add(value);
      }
    }
    noteFound ||= name === 'note';
    soundFound ||= name === 's' || name === 'sound';
    banked ||= name === 'bank';
    node = receiver;
  }
  if (banked) sounds.clear();
  return { notes, sounds };
}
