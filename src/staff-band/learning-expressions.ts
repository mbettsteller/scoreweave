import { Pattern } from '@strudel/core';
import { registerTranspilerPlugin, transpiler } from '@strudel/transpiler';
import { bindLearningTidal, learningScope } from './learning-scope';

const tempoNames = ['setcpm', 'setCpm', 'setcps', 'setCps'];
const methodNames = () => Object.entries(Object.getOwnPropertyDescriptors(Pattern.prototype))
  .filter(([name, descriptor]) => name !== 'constructor' && (
    name.startsWith('_') ? ['_staff', '_pianoroll', '_punchcard'].includes(name)
      : typeof descriptor.value === 'function' || typeof descriptor.get === 'function' && typeof Reflect.get(Pattern.prototype, `_${name}`) === 'function'
  ))
  .map(([name]) => name);

export function learningMethodNames() {
  return [...new Set([...methodNames(), '_pianoroll'])];
}

export const learningFunctionNames = [...new Set([
  ...Object.entries(learningScope()).filter(([, value]) => typeof value === 'function').map(([name]) => name),
  ...learningMethodNames(), ...tempoNames,
])];

export function isLearningCallable(name: string) {
  return learningFunctionNames.includes(name) || learningMethodNames().includes(name)
    || typeof learningScope()[name] === 'function';
}

// Insert a marker after Strudel's AST transforms, while the original top-level
// statement lines are still known. The transpiler adds the final return itself.
registerTranspilerPlugin({
  walk({ options }) {
    const marker = options.statementMarker;
    if (!marker) return;
    let lines: number[] = [];
    return {
      enter(node) {
        if (node.type === 'Program') lines = node.body.map(statement => statement.loc?.start.line ?? 1);
      },
      leave(node) {
        if (node.type !== 'Program') return;
        node.body = node.body.flatMap((statement, index) => {
          const position = { start: statement.start, end: statement.start };
          return [{
            ...position,
            type: 'ExpressionStatement',
            expression: {
              ...position,
              type: 'CallExpression',
              callee: { ...position, type: 'Identifier', name: marker },
              arguments: [
                { ...position, type: 'Literal', value: lines[index] },
                { ...position, type: 'Literal', value: index },
              ],
              optional: false,
            },
          }, statement];
        });
      },
    };
  },
});

export function transpileLearningExpressions(source: string) {
  let statementMarker = '__scoreweaveStatement';
  while (source.includes(statementMarker)) statementMarker += '_';
  return { ...transpiler(source, { statementMarker }), statementMarker };
}

export function runLearningExpressions(
  { output, statementMarker }: ReturnType<typeof transpileLearningExpressions>,
  bindings: Record<string, unknown>,
  statement: (line: number, index: number) => void,
): unknown {
  const scope = { ...learningScope(), ...bindings, [statementMarker]: statement };
  bindLearningTidal(scope);
  const evaluate = Function(...Object.keys(scope), `"use strict"; {\n${output}\n}`);
  return evaluate(...Object.values(scope));
}
