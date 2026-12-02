import { parse, type AnyNode, type Expression } from 'acorn';
import {
  add, arp, arrange, beat, cat, choose, chooseCycles, chord, chunk, compress, controls, degrade, degradeBy,
  div, early, echo, euclid, euclidRot, every, fast, fastcat, fit, freq, hurry, inside, irand,
  isControlName, iter, iterBack, jux, juxBy, late, mask, mod, mul, n, never, note, off, often,
  outside, pace, palindrome, Pattern, perlin, pick, ply, pow, pure, rand, range, range2, rarely,
  repeatCycles, rev, s, saw, scramble, seed, segment, seq, sequence, shuffle, silence, sine, slow,
  slowcat, sometimes, sometimesBy, sound, square, stack, struct, sub, superimpose, swing,
  timeCat, tri, undegrade, undegradeBy, when, within, zoom, always,
} from '@strudel/core';
import * as tonal from '@strudel/tonal';
import { h, m, mini, minify } from '@strudel/mini';
import { checkedDensity, checkedFactor, miniEventEstimate } from './learning-density';

const patternBindings = {
  add, arp, arrange, beat, cat, choose, chooseCycles, chord, chunk, compress, degrade, degradeBy,
  div, early, echo, euclid, euclidRot, every, fast, fastcat, fit, freq, hurry, inside, irand,
  iter, iterBack, jux, juxBy, late, mask, mod, mul, n, never, note, off, often, outside, pace,
  palindrome, perlin, pick, ply, pow, pure, rand, range, range2, rarely, repeatCycles, rev, s, saw,
  scramble, seed, segment, seq, sequence, shuffle, silence, sine, slow, slowcat, sometimes,
  sometimesBy, sound, square, stack, struct, sub, superimpose, swing, timeCat, tri, undegrade,
  undegradeBy, when, within, zoom, always,
};
const isControl = (name: string) => isControlName(name) && name !== 'source' && name !== 'src';
const safeControls = Object.entries(controls).filter(([name]) => isControl(name));
const safeTonal = { scale: tonal.scale, transpose: tonal.transpose, trans: tonal.trans,
  scaleTranspose: tonal.scaleTranspose, scaleTrans: tonal.scaleTrans, strans: tonal.strans,
  rootNotes: tonal.rootNotes, voicing: tonal.voicing, voicings: tonal.voicings };
const methodNames = new Set([...Object.keys(patternBindings), ...Object.keys(safeTonal), 'layer', 'p', 'staff', '_staff', '_pianoroll']);
const expansionArgs = new Map<string, number[]>([
  ['fast', [0]], ['slow', [0]], ['hurry', [0]], ['ply', [0]], ['segment', [0]], ['echo', [0]],
  ['iter', [0]], ['iterBack', [0]], ['repeatCycles', [0]], ['pace', [0]], ['chunk', [0]], ['swing', [0]],
  ['euclid', [0, 1]], ['euclidRot', [0, 1, 2]], ['inside', [0]], ['outside', [0]],
]);
const functionNames = new Map<unknown, string>(Object.entries(patternBindings).map(([name, value]) => [value, name]));

const methodCandidates = [...new Set([...safeControls.map(([name]) => name), ...methodNames])]
  .filter(name => name !== 'p');
export const learningFunctionNames = [...methodCandidates, 'h', 'mini', 'minify', 'setcpm', 'setcps'];

export function learningMethodNames() {
  return methodCandidates.filter(name => name === '_staff' || name === '_pianoroll'
    || typeof Object.getOwnPropertyDescriptor(Pattern.prototype, name)?.value === 'function');
}

// Some controls expose methods under names beyond their exported binding names.
export function isLearningCallable(name: string) {
  return learningFunctionNames.includes(name) || (isControl(name)
    && typeof Object.getOwnPropertyDescriptor(Pattern.prototype, name)?.value === 'function');
}

export class UnknownLearningFunction extends Error {
  constructor(public readonly functionName: string) {
    super(`Unknown function: ${functionName}`);
  }
}

// The transpiler supplies the Mini Notation ranges and widget IDs. Interpret its output with
// explicit bindings and Pattern methods so editable code cannot reach the page's JS globals.
export function runLearningExpressions(
  output: string,
  setcpm: (value: unknown) => void,
  statement: (index: number) => void,
) {
  const estimates = new WeakMap<Pattern, number>();
  const remember = (pattern: Pattern, estimate: number) => {
    estimates.set(pattern, checkedDensity(estimate));
    return pattern;
  };
  const quoted = (source: string) => `"${source}"`;
  const trackedMini = {
    m(source: string, offset: number) {
      const estimate = miniEventEstimate(quoted(source));
      return remember(m(source, offset), estimate);
    },
    h(source: string) {
      const estimate = miniEventEstimate(source);
      return remember(h(source), estimate);
    },
    mini(...sources: string[]) {
      const estimate = sources.reduce((count, source) => checkedDensity(count + miniEventEstimate(quoted(source))), 0);
      return remember(mini(...sources), estimate);
    },
    minify(value: unknown) {
      return typeof value === 'string' ? trackedMini.mini(value) : minify(value);
    },
  };
  const scope = new Map<string, unknown>([...safeControls, ...Object.entries({ ...patternBindings, ...safeTonal,
    ...trackedMini, setcpm,
    setcps: (value: unknown) => setcpm(Number(value) * 60),
  })]);
  let value: unknown;
  const { body } = parse(output, { ecmaVersion: 2022 });

  for (const [index, node] of body.entries()) {
    statement(index);
    switch (node.type) {
      case 'EmptyStatement':
        break;
      case 'ExpressionStatement':
        value = expression(node.expression, scope, estimates, 0);
        break;
      case 'VariableDeclaration':
        for (const item of node.declarations) {
          if (item.id.type !== 'Identifier' || !item.init) throw unsupported(item);
          scope.set(item.id.name, expression(item.init, scope, estimates, 0));
        }
        value = undefined;
        break;
      default:
        throw unsupported(node);
    }
  }
  return value;
}

function unsupported(node: AnyNode) {
  return new Error(`Unsupported code: ${node.type}`);
}

function expression(node: AnyNode, scope: ReadonlyMap<string, unknown>, estimates: WeakMap<Pattern, number>, depth: number): unknown {
  if (depth > 100) throw new Error('The expression is nested too deeply.');
  const read = (child: AnyNode) => expression(child, scope, estimates, depth + 1);
  switch (node.type) {
    case 'Literal':
      if (node.value !== null && typeof node.value === 'object') throw unsupported(node);
      return node.value;
    case 'Identifier':
      if (!scope.has(node.name)) throw new UnknownLearningFunction(node.name);
      return scope.get(node.name);
    case 'UnaryExpression': {
      const value = read(node.argument);
      if (node.operator === '-') return -Number(value);
      if (node.operator === '+') return Number(value);
      if (node.operator === '!') return !value;
      throw unsupported(node);
    }
    case 'BinaryExpression': {
      const left = read(node.left);
      const right = read(node.right);
      if (node.operator === '===') return left === right;
      if (node.operator === '!==') return left !== right;
      if (typeof left !== 'number' || typeof right !== 'number') throw unsupported(node);
      switch (node.operator) {
        case '+': return left + right;
        case '-': return left - right;
        case '*': return left * right;
        case '/': return left / right;
        case '%': return left % right;
        case '**': return left ** right;
        case '<': return left < right;
        case '<=': return left <= right;
        case '>': return left > right;
        case '>=': return left >= right;
        default: throw unsupported(node);
      }
    }
    case 'ConditionalExpression':
      return read(node.test) ? read(node.consequent) : read(node.alternate);
    case 'ArrayExpression':
      return node.elements.map(element => element && read(element));
    case 'ObjectExpression': {
      const result = Object.create(null) as Record<string, unknown>;
      for (const property of node.properties) {
        if (property.type !== 'Property' || property.computed || property.kind !== 'init' || property.method) {
          throw unsupported(property);
        }
        const key = property.key.type === 'Identifier' ? property.key.name : read(property.key);
        if (typeof key !== 'string' || Object.hasOwn(Object.prototype, key)) throw unsupported(property);
        result[key] = read(property.value);
      }
      return result;
    }
    case 'CallExpression': {
      if (node.optional) throw unsupported(node);
      const args = node.arguments.map(read);
      if (node.callee.type === 'MemberExpression') {
        return callPatternMethod(node.callee, read, args, estimates);
      }
      const callable = read(node.callee);
      if (typeof callable !== 'function') throw new Error('Expected a Strudel function.');
      const name = functionNames.get(callable) ?? '';
      return applyPatternCall(name, callable, undefined, args, estimates);
    }
    case 'ArrowFunctionExpression': {
      if (node.async || node.body.type === 'BlockStatement') throw unsupported(node);
      const body = node.body;
      const names = node.params.map(param => {
        if (param.type !== 'Identifier') throw unsupported(param);
        return param.name;
      });
      const captured = new Map(scope);
      return (...args: unknown[]) => {
        const local = new Map(captured);
        names.forEach((name, index) => local.set(name, args[index]));
        return expression(body, local, estimates, depth + 1);
      };
    }
    default:
      throw unsupported(node);
  }
}

function callPatternMethod(
  node: Extract<Expression, { type: 'MemberExpression' }>,
  read: (node: AnyNode) => unknown,
  args: unknown[],
  estimates: WeakMap<Pattern, number>,
) {
  if (node.computed || node.optional || node.property.type !== 'Identifier') throw unsupported(node);
  const name = node.property.name;
  if (!methodNames.has(name) && !isControl(name)) throw new UnknownLearningFunction(name);
  const receiver = read(node.object);
  if (!(receiver instanceof Pattern)) throw new Error(`Expected a pattern before .${name}()`);
  const method: unknown = Object.getOwnPropertyDescriptor(Pattern.prototype, name)?.value;
  if (typeof method !== 'function') throw new UnknownLearningFunction(name);
  return applyPatternCall(name, method, receiver, args, estimates);
}

function applyPatternCall(
  name: string, method: Function, receiver: Pattern | undefined, args: unknown[], estimates: WeakMap<Pattern, number>,
) {
  const estimate = (value: unknown): number => value instanceof Pattern ? estimates.get(value) ?? 1
    : Array.isArray(value) ? value.reduce((count, item) => count + estimate(item), 0) : 0;
  let events = Math.max(1, estimate(receiver) + args.reduce<number>((count, value) => count + estimate(value), 0));
  for (const index of expansionArgs.get(name) ?? []) {
    if (index >= args.length) continue;
    const inverse = name === 'slow';
    const arg = args[index];
    if (arg instanceof Pattern) {
      args[index] = arg.fmap(value => {
        checkedFactor(value, inverse);
        return value;
      });
      events *= 16;
    } else {
      events *= checkedFactor(arg, inverse);
    }
  }
  checkedDensity(events);
  const result: unknown = Reflect.apply(method, receiver, args);
  if (result instanceof Pattern && !estimates.has(result)) estimates.set(result, events);
  return result;
}
