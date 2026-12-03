import { isControlName, Pattern } from '@strudel/core';
import type { AnyNode, Program } from 'acorn';
import { analyze } from 'eslint-scope';
import { isLearningPatternProperty, propertyName } from './learning-expressions';
import type { LearningError } from './strudel';

const external = new Set([
  'midi', 'midin', 'midikeys', 'midimaps', 'enableWebMidi', 'WebMidi',
  'osc', 'oscOutput', 'superdirt', 'superdirtOutput', 'serial', 'getWriter', 'mqtt',
  'websocket', 'gamepad', 'getGamepadStates', 'clearGamepadStates', 'motion', 'enableMotion',
  'hydra', 'initHydra', 'clearHydra', 'csound', 'csoundm', 'loadCSound', 'loadCsound', 'loadcsound', 'loadOrc',
]);
const patternFactories = new Set([
  'note', 'freq', 'n', 's', 'sound', 'stack', 'cat', 'slowcat', 'seq', 'sequence',
  'fastcat', 'mini', 'pure', 'h', 'm', 'tidal', 'mondo', 'reify', 'cpm',
]);
const inspections = new Set([
  'query', 'queryArc', 'firstCycle', 'firstCycleValues', 'showFirstCycle', 'toString', 'drawLine',
]);

function isNode(value: unknown): value is AnyNode {
  return typeof value === 'object' && value !== null && 'type' in value && 'start' in value;
}

function walk(node: AnyNode, visit: (node: AnyNode) => void) {
  visit(node);
  for (const value of Object.values(node)) {
    if (isNode(value)) walk(value, visit);
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) walk(child, visit);
    }
  }
}

export function analyzeLearningNames(
  program: Program, source: string, bindings: Readonly<Record<string, unknown>>,
) {
  const analysis = analyze(program, { ecmaVersion: 2022, sourceType: 'script', impliedStrict: true, optimistic: true, ignoreEval: true });
  const unknown = new Map<number, LearningError>();
  const unsupported = new Map<number, LearningError>();
  const localReferences = new Map(analysis.scopes.flatMap(scope => scope.references
    .filter(reference => reference.resolved)
    .map(reference => [reference.identifier.range?.[0], reference.resolved] as const)));
  const registered = new Set<string>();
  walk(program, node => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || node.callee.name !== 'register'
      || localReferences.has(node.callee.start)) return;
    const names = node.arguments[0];
    for (const name of names?.type === 'ArrayExpression' ? names.elements : [names]) {
      if (name?.type === 'Literal' && typeof name.value === 'string') registered.add(name.value);
    }
  });

  function isPattern(node: AnyNode, seen = new Set<AnyNode>()): boolean {
    if (seen.has(node)) return false;
    seen.add(node);
    switch (node.type) {
      case 'Identifier': {
        const local = localReferences.get(node.start);
        if (!local) return bindings[node.name] instanceof Pattern;
        const definition = local.defs.length === 1 ? local.defs[0] : undefined;
        const init = definition?.type === 'Variable' && definition.parent.kind === 'const' ? definition.node.init : undefined;
        return isNode(init) && isPattern(init, seen);
      }
      case 'Literal': return typeof node.value === 'string' && source[node.start] === '"';
      case 'NewExpression': return node.callee.type === 'Identifier' && node.callee.name === 'Pattern'
        && !localReferences.has(node.callee.start);
      case 'CallExpression': {
        const { callee } = node;
        if (callee.type === 'Identifier' && !localReferences.has(callee.start)) {
          return patternFactories.has(callee.name) || isControlName(callee.name);
        }
        if (callee.type === 'MemberExpression') {
          const name = propertyName(callee);
          return !!name && !inspections.has(name) && isPattern(callee.object, seen);
        }
        return false;
      }
      default: return false;
    }
  }

  function report(name: string, position: number, end: number, line: number, kind: 'function' | 'external') {
    const diagnostic = {
      kind, functionName: name, position, end, line,
      raw: kind === 'external' ? `${name} works on strudel.cc only.` : `Unknown function: ${name}`,
    };
    const index = program.body.findIndex(statement => statement.start <= position && position < statement.end);
    if (kind === 'external') {
      const previous = unsupported.get(index);
      if (!previous || position < (previous.position ?? Infinity)) unsupported.set(index, diagnostic);
    } else {
      const previous = unknown.get(index);
      if (!previous || position < (previous.position ?? Infinity)) unknown.set(index, diagnostic);
    }
  }

  for (const { identifier } of analysis.globalScope.through) {
    const { name, range, loc } = identifier;
    if (!range || !loc || Object.hasOwn(bindings, name) || name in globalThis) continue;
    report(name, range[0], range[1], loc.start.line, external.has(name) ? 'external' : 'function');
  }
  walk(program, node => {
    if (node.type !== 'MemberExpression' || !isPattern(node.object)) return;
    const name = propertyName(node);
    if (!name || !node.property.loc || isLearningPatternProperty(name) || registered.has(name)) return;
    report(name, node.property.start, node.property.end, node.property.loc.start.line,
      external.has(name) ? 'external' : 'function');
  });

  const error = [...unknown.entries()].filter(([statement]) => !unsupported.has(statement))
    .sort(([a], [b]) => a - b)[0]?.[1];
  return { error, unsupported };
}
