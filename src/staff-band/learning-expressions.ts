import { parse, type AnyNode, type Expression } from 'acorn';
import {
  add, arp, arrange, beat, cat, choose, chooseCycles, chord, chunk, compress, controls, degrade, degradeBy,
  div, early, echo, euclid, euclidRot, every, fast, fastcat, fit, freq, hurry, inside, irand,
  isControlName, iter, iterBack, jux, juxBy, late, mask, mod, mul, n, never, note, off, often,
  outside, pace, palindrome, Pattern, perlin, pick, ply, pow, pure, rand, range, range2, rarely,
  repeatCycles, rev, ribbon, s, saw, scramble, seed, segment, seq, sequence, shuffle, silence, sine, slow,
  slowcat, sometimes, sometimesBy, sound, square, stack, struct, sub, superimpose, swing,
  timeCat, tri, undegrade, undegradeBy, when, within, zoom, always,
} from '@strudel/core';
import * as tonal from '@strudel/tonal';
import { h, m, mini, minify } from '@strudel/mini';
import { checkedDensity, checkedFactor, miniEventEstimate, patternedFactor } from './learning-density';
import { registeredAliasGroups } from './learning-registered-aliases';

const patternBindings = {
  add, arp, arrange, beat, cat, choose, chooseCycles, chord, chunk, compress, degrade, degradeBy,
  div, early, echo, euclid, euclidRot, every, fast, fastcat, fit, freq, hurry, inside, irand,
  iter, iterBack, jux, juxBy, late, mask, mod, mul, n, never, note, off, often, outside, pace,
  palindrome, perlin, pick, ply, pow, pure, rand, range, range2, rarely, repeatCycles, rev, ribbon, s, saw,
  scramble, seed, segment, seq, sequence, shuffle, silence, sine, slow, slowcat, sometimes,
  sometimesBy, sound, square, stack, struct, sub, superimpose, swing, timeCat, tri, undegrade,
  undegradeBy, when, within, zoom, always,
};
const patternAliases = new Map<string, keyof typeof patternBindings>();
for (const group of registeredAliasGroups) {
  const canonical = group.find((name): name is keyof typeof patternBindings => Object.hasOwn(patternBindings, name));
  if (!canonical) continue;
  for (const name of group) {
    if (!Object.hasOwn(patternBindings, name)) patternAliases.set(name, canonical);
  }
}
const aliasBindings = Array.from(patternAliases, ([name, canonical]) => [name, patternBindings[canonical]] as const);

function patternMethod(name: string) {
  return Object.getOwnPropertyDescriptor(Pattern.prototype, name);
}

// Core installs each operator as a getter alongside its unpatterned _method.
const operatorNames = new Set(Object.getOwnPropertyNames(Pattern.prototype).filter(name =>
  typeof patternMethod(name)?.get === 'function' && typeof patternMethod(`_${name}`)?.value === 'function'));
const hasPatternMethod = (name: string) => operatorNames.has(name) || typeof patternMethod(name)?.value === 'function';
const isControl = (name: string) => isControlName(name) && name !== 'source' && name !== 'src';
const safeControls = Object.entries(controls).filter(([name]) => isControl(name));
const safeTonal = { scale: tonal.scale, transpose: tonal.transpose, trans: tonal.trans,
  scaleTranspose: tonal.scaleTranspose, scaleTrans: tonal.scaleTrans, strans: tonal.strans,
  rootNotes: tonal.rootNotes, voicing: tonal.voicing, voicings: tonal.voicings };
const methodNames = new Set([
  ...Object.keys(patternBindings), ...patternAliases.keys(), ...operatorNames, ...Object.keys(safeTonal),
  'layer', 'p', 'staff', '_staff', '_pianoroll',
]);
const expansionArgs = new Map<string, number[]>([
  ['fast', [0]], ['slow', [0]], ['hurry', [0]], ['ply', [0]], ['segment', [0]], ['echo', [0]],
  ['iter', [0]], ['iterBack', [0]], ['repeatCycles', [0]], ['pace', [0]], ['chunk', [0]], ['swing', [0]], ['ribbon', [1]],
  ['euclid', [0, 1]], ['euclidRot', [0, 1, 2]], ['inside', [0]], ['outside', [0]], ['every', [0]],
]);
const functionNames = new Map<unknown, string>(Object.entries(patternBindings).map(([name, value]) => [value, name]));
const parallelCallbacks = new Set(['superimpose', 'off', 'jux', 'juxBy', 'sometimes', 'sometimesBy', 'often', 'rarely', 'within']);
const alternateCallbacks = new Set(['always', 'every', 'when', 'chunk', 'inside', 'outside']);

const methodCandidates = [...new Set([...safeControls.map(([name]) => name), ...methodNames])]
  .filter(name => name !== 'p');
export const learningFunctionNames = [...methodCandidates, 'h', 'mini', 'minify', 'setcpm', 'setcps', 'setCps'];

export function learningMethodNames() {
  return methodCandidates.filter(name => name === '_staff' || name === '_pianoroll' || hasPatternMethod(name));
}

// Some controls expose methods under names beyond their exported binding names.
export function isLearningCallable(name: string) {
  return learningFunctionNames.includes(name) || (isControl(name) && hasPatternMethod(name));
}

export type LiteralControls = { notes?: ReadonlySet<string>; sounds?: ReadonlySet<string>; banked?: boolean };

type PatternMetadata = {
  estimates: WeakMap<Pattern, number>;
  values: WeakMap<Pattern, ReadonlySet<string>>;
  controls: WeakMap<Pattern, LiteralControls>;
};

// These methods change timing or presentation without introducing note or sound values.
const timeAndDisplayMethods = new Set([
  'fast', 'slow', 'hurry', 'early', 'late', 'rev', 'palindrome', 'iter', 'iterBack', 'repeatCycles',
  'ply', 'swing', 'zoom', 'fit', 'compress', 'euclid', 'euclidRot', 'ribbon', 'staff', '_staff', '_pianoroll',
]);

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
  literalControls: WeakMap<Pattern, LiteralControls>,
) {
  const metadata: PatternMetadata = { estimates: new WeakMap(), values: new WeakMap(), controls: literalControls };
  const remember = (pattern: Pattern, estimate: number, values?: ReadonlySet<string>) => {
    metadata.estimates.set(pattern, checkedDensity(estimate));
    if (values) metadata.values.set(pattern, values);
    return pattern;
  };
  const quoted = (source: string) => `"${source}"`;
  const trackedMini = {
    m(source: string, offset: number) {
      const values = new Set<string>();
      const estimate = miniEventEstimate(quoted(source), values);
      return remember(m(source, offset), estimate, values);
    },
    h(source: string) {
      const values = new Set<string>();
      const estimate = miniEventEstimate(source, values);
      return remember(h(source), estimate, values);
    },
    mini(...sources: string[]) {
      const values = new Set<string>();
      const estimate = sources.reduce((count, source) => checkedDensity(count + miniEventEstimate(quoted(source), values)), 0);
      return remember(mini(...sources), estimate, values);
    },
    minify(value: unknown) {
      return typeof value === 'string' ? trackedMini.mini(value) : minify(value);
    },
  };
  const setcps = (value: unknown) => setcpm(Number(value) * 60);
  const scope = new Map<string, unknown>([...safeControls, ...aliasBindings, ...Object.entries({ ...patternBindings, ...safeTonal,
    ...trackedMini, setcpm, setcps, setCps: setcps,
  })]);
  let value: unknown;
  const { body } = parse(output, { ecmaVersion: 2022 });

  for (const [index, node] of body.entries()) {
    statement(index);
    switch (node.type) {
      case 'EmptyStatement':
        break;
      case 'ExpressionStatement':
        value = expression(node.expression, scope, metadata, 0);
        break;
      case 'VariableDeclaration':
        for (const item of node.declarations) {
          if (item.id.type !== 'Identifier' || !item.init) throw unsupported(item);
          scope.set(item.id.name, expression(item.init, scope, metadata, 0));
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

function expression(node: AnyNode, scope: ReadonlyMap<string, unknown>, metadata: PatternMetadata, depth: number): unknown {
  if (depth > 100) throw new Error('The expression is nested too deeply.');
  const read = (child: AnyNode) => expression(child, scope, metadata, depth + 1);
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
        return callPatternMethod(node.callee, read, args, metadata);
      }
      const callable = read(node.callee);
      if (typeof callable !== 'function') throw new Error('Expected a Strudel function.');
      const name = functionNames.get(callable) ?? '';
      return applyPatternCall(name, callable, undefined, args, metadata);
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
        return expression(body, local, metadata, depth + 1);
      };
    }
    default:
      throw unsupported(node);
  }
}

type MethodAccess = Extract<Expression, { type: 'MemberExpression' }>;

function methodName(node: MethodAccess) {
  if (node.computed || node.optional || node.property.type !== 'Identifier') throw unsupported(node);
  return node.property.name;
}

function callPatternMethod(
  node: MethodAccess,
  read: (node: AnyNode) => unknown,
  args: unknown[],
  metadata: PatternMetadata,
) {
  const property = methodName(node);
  const operatorAccess = node.object.type === 'MemberExpression' ? node.object : undefined;
  const name = operatorAccess ? methodName(operatorAccess) : property;
  const operator = operatorNames.has(name);
  if (operatorAccess && !operator) throw unsupported(operatorAccess);
  if (!methodNames.has(name) && !isControl(name)) throw new UnknownLearningFunction(name);
  const receiver = read(operatorAccess?.object ?? node.object);
  if (!(receiver instanceof Pattern)) throw new Error(`Expected a pattern before .${name}()`);
  const descriptor = patternMethod(name);
  const method: unknown = operator ? descriptor?.get?.call(receiver) : descriptor?.value;
  if (typeof method !== 'function') throw new UnknownLearningFunction(name);
  // The getter captures its Pattern receiver. Only its own join functions can be called.
  const callable: unknown = operatorAccess ? Object.getOwnPropertyDescriptor(method, property)?.value : method;
  if (typeof callable !== 'function') throw new UnknownLearningFunction(property);
  return applyPatternCall(patternAliases.get(name) ?? name, callable, receiver, args, metadata);
}

function applyPatternCall(
  name: string, method: Function, receiver: Pattern | undefined, args: unknown[], metadata: PatternMetadata,
) {
  const { estimates } = metadata;
  const estimate = (value: unknown): number => value instanceof Pattern ? estimates.get(value) ?? 1
    : Array.isArray(value) ? value.reduce((count, item) => count + estimate(item), 0) : 0;
  // An operator may combine every event from one side with every event from the other.
  let events = receiver && operatorNames.has(name)
    ? Math.max(1, estimate(receiver)) * Math.max(1, args.reduce<number>((count, value) => count + Math.max(1, estimate(value)), 0))
    : Math.max(1, estimate(receiver) + args.reduce<number>((count, value) => count + estimate(value), 0));
  let callbackFactor = 1;
  for (const index of expansionArgs.get(name) ?? []) {
    if (index >= args.length) continue;
    const inverse = name === 'slow' || name === 'ribbon';
    const arg = args[index];
    const factor = arg instanceof Pattern ? patternedFactor(metadata.values.get(arg), inverse) : checkedFactor(arg, inverse);
    if (arg instanceof Pattern) {
      args[index] = arg.fmap(value => {
        checkedFactor(value, inverse);
        return value;
      });
    }
    if (name === 'inside') callbackFactor = factor;
    if (name !== 'every') events *= factor;
  }
  checkedDensity(events);

  const input = receiver ?? args.at(-1);
  let callArgs = args;
  if (input instanceof Pattern && (name === 'layer' || parallelCallbacks.has(name) || alternateCallbacks.has(name))) {
    const base = input;
    const parallel = parallelCallbacks.has(name);
    const inputEvents = estimate(base);
    let branches = parallel ? inputEvents : 0;
    function outputDensity(output: unknown): number {
      if (output instanceof Pattern) return estimates.get(output) ?? inputEvents;
      if (typeof output === 'string') return miniEventEstimate(`"${output}"`);
      if (Array.isArray(output)) return output.reduce((total, entry) => checkedDensity(total + outputDensity(entry)), 0);
      return 1;
    }
    // Measure callback branches before constructing lazy Strudel transformations.
    // The branch may add notes independently of the original pattern.
    function measureCallback(argument: unknown): unknown {
      if (Array.isArray(argument)) return argument.map(measureCallback);
      if (typeof argument !== 'function') return argument;
      const callback = argument;
      const callbackName = functionNames.get(callback) ?? '';
      function transform(pattern: Pattern) {
        if (!estimates.has(pattern)) estimates.set(pattern, inputEvents);
        const output: unknown = callbackName
          ? applyPatternCall(callbackName, callback, undefined, [pattern], metadata)
          : Reflect.apply(callback, undefined, [pattern]);
        return { output, density: outputDensity(output) };
      }
      const first = transform(base);
      branches = checkedDensity(branches + first.density);
      return (pattern: Pattern) => {
        if (pattern === base) return first.output;
        const next = transform(pattern);
        checkedDensity((branches - first.density + next.density) * callbackFactor);
        return next.output;
      };
    }
    callArgs = args.map(measureCallback);
    const callbackEvents = checkedDensity(branches * callbackFactor);
    events = name === 'layer' ? callbackEvents : Math.max(events, callbackEvents);
  }

  const result: unknown = Reflect.apply(method, receiver, callArgs);
  if (name && !receiver && typeof result === 'function') {
    return (...rest: unknown[]) => applyPatternCall(name, method, undefined, [...args, ...rest], metadata);
  }
  if (result instanceof Pattern) {
    if (!estimates.has(result)) estimates.set(result, events);
    const controls = literalControls(name, receiver, args, metadata);
    if (controls) metadata.controls.set(result, controls);
  }
  return result;
}

function literalControls(name: string, receiver: Pattern | undefined, args: unknown[], metadata: PatternMetadata): LiteralControls | undefined {
  const previous = receiver && metadata.controls.get(receiver);
  if (!receiver && args.length !== 1) return;
  if (name === 'bank') return { ...previous, banked: true, sounds: undefined };
  if (name === 'note' || name === 's' || name === 'sound') {
    const argument = args[0];
    const literals = argument instanceof Pattern ? metadata.values.get(argument) : undefined;
    const values = literals && new Set([...literals].filter(value => Number.isNaN(Number(value))));
    return name === 'note' ? { ...previous, notes: values } : { ...previous, sounds: previous?.banked ? undefined : values };
  }
  if (timeAndDisplayMethods.has(name) || isControl(name)) return previous;
}
