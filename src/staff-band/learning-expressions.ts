import { Pattern, silence } from '@strudel/core';
import { registerTranspilerPlugin, transpiler } from '@strudel/transpiler';
import type { AnyNode } from 'acorn';
import { visualMethodNames } from '../learning-editor/visual-sources';
import { bindLearningLanguages, learningScope } from './learning-scope';
import { learningReplNames } from './learning-repl';

const localPatternMethods = new Set(['p', 'q', 'cpm', 'staff', '_staff', '_pianoroll', ...visualMethodNames]);
const patternInstanceProperties = new Set(['query', '__pure', '__pure_loc', '__steps', '_Pattern']);
const isNumberedProperty = (name: string) => /^[dpq][1-9]$/.test(name);
const isFunction = (node: AnyNode) => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression'
  || node.type === 'ArrowFunctionExpression';
export type LearningPatternMethods = Record<string, (pattern: Pattern, ...args: unknown[]) => Pattern>;

export function isLearningNode(value: unknown): value is AnyNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string';
}

export function walkLearningNodes(node: AnyNode, visit: (node: AnyNode) => void) {
  visit(node);
  for (const value of Object.values(node)) {
    if (isLearningNode(value)) walkLearningNodes(value, visit);
    if (Array.isArray(value)) {
      for (const child of value) if (isLearningNode(child)) walkLearningNodes(child, visit);
    }
  }
}

export function propertyName(access: Extract<AnyNode, { type: 'MemberExpression' }>) {
  const { property } = access;
  return !access.computed && property.type === 'Identifier' ? property.name
    : access.computed && property.type === 'Literal' && typeof property.value === 'string' ? property.value
      : undefined;
}

export function isLearningPatternProperty(name: string) {
  return name in Pattern.prototype || patternInstanceProperties.has(name) || localPatternMethods.has(name) || isNumberedProperty(name);
}

const methodNames = () => Object.entries(Object.getOwnPropertyDescriptors(Pattern.prototype))
  .filter(([name, descriptor]) => name !== 'constructor' && (
    name.startsWith('_') ? ['_staff', '_pianoroll', '_punchcard'].includes(name)
      : typeof descriptor.value === 'function' || typeof descriptor.get === 'function' && typeof Reflect.get(Pattern.prototype, `_${name}`) === 'function'
  ))
  .map(([name]) => name);

export function learningMethodNames() {
  return [...new Set([...methodNames(), ...localPatternMethods])];
}

export const learningFunctionNames = [...new Set([
  ...Object.entries(learningScope()).filter(([, value]) => typeof value === 'function').map(([name]) => name),
  ...learningMethodNames(), ...learningReplNames, 'slider',
])];

export function isLearningCallable(name: string) {
  return learningFunctionNames.includes(name) || learningMethodNames().includes(name)
    || typeof learningScope()[name] === 'function';
}

function learningCall(name: string, args: Extract<AnyNode, { type: 'CallExpression' }>['arguments'] = []): Extract<AnyNode, { type: 'CallExpression' }> {
  return { type: 'CallExpression', callee: { type: 'Identifier', name }, arguments: args, optional: false } as Extract<AnyNode, { type: 'CallExpression' }>;
}

// Insert a marker after Strudel's AST transforms, while the original top-level
// statement lines are still known. The transpiler adds the final return itself.
registerTranspilerPlugin({
  walk({ options }) {
    const learning = options.learning;
    if (!learning) return;
    let lines: number[] = [];
    let functionDepth = 0;
    return {
      enter(node) {
        if (node.type === 'Program') lines = node.body.map(statement => statement.loc?.start.line ?? 1);
        if (isFunction(node)) functionDepth++;
      },
      leave(node, parent) {
        if (isFunction(node)) functionDepth--;
        if (functionDepth === 0 && (node.type === 'AwaitExpression' || node.type === 'ForOfStatement' && node.await)) {
          learning.markAsync();
        }
        const guard = learning.awaitGuard;
        if (guard && node.type === 'AwaitExpression') {
          this.replace(learningCall(guard.resume, [{ ...node, argument: learningCall(guard.settle, [node.argument]) }]));
          return;
        }
        if (guard && node.type === 'ForOfStatement' && node.await) {
          const start = { start: node.body.start, end: node.body.start, type: 'ExpressionStatement', expression: learningCall(guard.resume) } as const;
          node.body = node.body.type === 'BlockStatement'
            ? { ...node.body, body: [start, ...node.body.body] }
            : { start: node.body.start, end: node.body.end, type: 'BlockStatement', body: [start, node.body] };
        }
        if (node.type === 'CallExpression' && !node.optional && node.callee.type === 'MemberExpression') {
          const access = node.callee;
          const name = propertyName(access);
          const checked = learning.checkedMethods?.has(access.property.start);
          if (name && (checked || localPatternMethods.has(name)) && !access.optional && access.object.type !== 'Super') {
            const position = { start: access.start, end: access.end };
            // Resolve the method before evaluating its arguments, like a normal member call.
            node.callee = {
              ...position, type: 'CallExpression', optional: false,
              callee: { ...position, type: 'Identifier', name: learning.method },
              arguments: [access.object, { ...position, type: 'Literal', value: name },
                { ...position, type: 'Literal', value: true }, { ...position, type: 'Literal', value: checked ? access.property.start : null }],
            };
          }
        }
        if (node.type === 'MemberExpression' && !node.optional && node.object.type !== 'Super') {
          const name = propertyName(node);
          if (name && isNumberedProperty(name)) {
            const position = { start: node.start, end: node.end };
            const called = parent?.type === 'CallExpression' && parent.callee === node;
            this.replace({
              ...position, type: 'CallExpression', optional: false,
              callee: { ...position, type: 'Identifier', name: learning.method },
              arguments: [
                node.object, { ...position, type: 'Literal', value: name }, { ...position, type: 'Literal', value: called },
              ],
            });
          }
        }
        if (node.type !== 'Program') return;
        walkLearningNodes(node, child => {
          if (child.type === 'Identifier' && child.name === 'tidal') learning.markTidal();
          if ((child.type === 'Identifier' || child.type === 'Literal') && typeof child.start === 'number') {
            learning.retainedNames.add(child.start);
          }
        });
        node.body = node.body.flatMap((statement, index) => {
          const position = { start: statement.start, end: statement.start };
          if (learning.omit.has(index)) {
            return [{
              ...position, type: 'ExpressionStatement',
              expression: { ...position, type: 'Identifier', name: 'silence' },
            }];
          }
          return [{
            ...position,
            type: 'ExpressionStatement',
            expression: {
              ...position,
              type: 'CallExpression',
              callee: { ...position, type: 'Identifier', name: learning.statement },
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

export function transpileLearningExpressions(source: string, omit: ReadonlySet<number> = new Set(), guardAsync = false, checkedMethods?: ReadonlySet<number>) {
  let prefix = '__scoreweave';
  while (source.includes(prefix)) prefix += '_';
  const statement = prefix + 'Statement';
  const method = prefix + 'Method';
  const awaitGuard = guardAsync ? { settle: prefix + 'Settle', resume: prefix + 'Resume' } : undefined;
  let needsAsync = false;
  let usesTidal = false;
  const retainedNames = new Set<number>();
  const program = transpiler(source, {
    learning: { statement, method, omit, retainedNames, awaitGuard, checkedMethods,
      markAsync: () => { needsAsync = true; }, markTidal: () => { usesTidal = true; } },
  });
  return { ...program, statement, method, needsAsync, retainedNames, awaitGuard, usesTidal };
}

const AsyncFunction: FunctionConstructor = Object.getPrototypeOf(async () => {}).constructor;

export function runLearningExpressions(
  program: ReturnType<typeof transpileLearningExpressions>,
  bindings: Record<string, unknown>,
  statement: (line: number, index: number) => void,
  methods: LearningPatternMethods,
  allowAsync: boolean,
  { guardContinuation, missingMethod }: { guardContinuation?: () => void; missingMethod?: (position: number) => never } = {},
): unknown {
  const lookup = (receiver: unknown, name: string, bind = true, position?: number | null) => {
    const handler = methods[name];
    if (receiver instanceof Pattern && handler) return (...args: unknown[]) => handler(receiver, ...args);
    if (receiver instanceof Pattern && isNumberedProperty(name)) {
      return name[0] === 'q' ? silence : methods.p(receiver, Number(name[1]));
    }
    if (receiver === null || receiver === undefined) throw new TypeError(`Cannot read ${name} of ${receiver}.`);
    if (position != null && receiver instanceof Pattern && !(name in receiver)) missingMethod?.(position);
    const value: unknown = Reflect.get(Object(receiver), name);
    return bind && typeof value === 'function' ? value.bind(receiver) : value;
  };
  const scope = { ...learningScope(), ...bindings, [program.statement]: statement, [program.method]: lookup };
  if (program.awaitGuard) {
    type AwaitOutcome = { value: unknown } | { error: unknown };
    scope[program.awaitGuard.settle] = async (awaited: unknown): Promise<AwaitOutcome> => {
      try { return { value: await awaited }; }
      catch (error) { return { error }; }
    };
    scope[program.awaitGuard.resume] = (outcome?: AwaitOutcome) => {
      guardContinuation?.();
      if (outcome && 'error' in outcome) throw outcome.error;
      return outcome?.value;
    };
  }
  bindLearningLanguages(scope);
  const compile = allowAsync && program.needsAsync ? AsyncFunction : Function;
  const evaluate = compile(...Object.keys(scope), `"use strict"; {\n${program.output}\n}`);
  return evaluate(...Object.values(scope));
}
