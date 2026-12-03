import { isControlName, Pattern } from '@strudel/core';
import type { AnyNode, Program } from 'acorn';
import { analyze, type Reference } from 'eslint-scope';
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

function walk(node: AnyNode, visit: (node: AnyNode) => void | false) {
  if (visit(node) === false) return;
  for (const value of Object.values(node)) {
    if (isNode(value)) walk(value, visit);
    if (Array.isArray(value)) {
      for (const child of value) if (isNode(child)) walk(child, visit);
    }
  }
}

function kabelsalatNodes(program: Program) {
  const lowered = new Set<object>();
  function mark(node: AnyNode) {
    if (node.type === 'CallExpression') {
      const { callee, arguments: args } = node;
      const name = callee.type === 'Identifier' ? callee.name
        : callee.type === 'MemberExpression' && !callee.computed ? propertyName(callee) : undefined;
      // The pinned Kabelsalat transpiler pulls these pattern arguments back into JavaScript.
      if (name === 'S') {
        walk(callee, child => { lowered.add(child); });
        for (const arg of args.slice(1)) walk(arg, child => { lowered.add(child); });
        return false;
      }
      if (name === 'm' && args[0]?.type === 'Literal' && typeof args[0].value === 'string') return false;
    }
    lowered.add(node);
  }
  walk(program, node => {
    if (node.type !== 'CallExpression') return;
    const callee = node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee;
    const name = callee.type === 'Identifier' ? callee.name
      : callee.type === 'MemberExpression' && !callee.computed ? propertyName(callee) : undefined;
    if (name !== 'K') return;
    lowered.add(callee);
    if (node.arguments[0]) walk(node.arguments[0], mark);
  });
  return lowered;
}

function omitDependentStatements(
  references: Reference[],
  lowered: ReadonlySet<object>,
  indexAt: (position: number) => number,
  unsupported: Map<number, LearningError>,
) {
  type Dependency = { consumer: number; declarations: Set<number>; identifier: Reference['identifier'] };
  const callers = new Map<number, Dependency[]>();
  for (const { identifier, resolved } of references) {
    if (!resolved?.defs.length || !identifier.range || lowered.has(identifier)) continue;
    const consumer = indexAt(identifier.range[0]);
    const declarations = new Set(resolved.defs.map(definition => indexAt(definition.name.range?.[0] ?? -1)));
    if (declarations.has(consumer) || declarations.has(-1)) continue;
    const dependency = { consumer, declarations, identifier };
    for (const declaration of declarations) {
      const uses = callers.get(declaration) ?? [];
      uses.push(dependency);
      callers.set(declaration, uses);
    }
  }
  // Map iteration also visits statements added by this loop, following chains of omitted bindings.
  for (const [statement, warning] of unsupported) {
    for (const { consumer, declarations, identifier } of callers.get(statement) ?? []) {
      if (unsupported.has(consumer) || ![...declarations].every(declaration => unsupported.has(declaration))) continue;
      unsupported.set(consumer, {
        ...warning, line: identifier.loc?.start.line, position: identifier.range?.[0], end: identifier.range?.[1],
      });
    }
  }
}

export function analyzeLearningNames(
  program: Program, source: string, bindings: Readonly<Record<string, unknown>>,
) {
  const analysis = analyze(program, { ecmaVersion: 2022, sourceType: 'script', impliedStrict: true, optimistic: true, ignoreEval: true });
  const unknown = new Map<number, LearningError>();
  const unsupported = new Map<number, LearningError>();
  const lowered = kabelsalatNodes(program);
  const references = analysis.scopes.flatMap(scope => scope.references);
  const localReferences = new Map(references.filter(reference => reference.resolved)
    .map(reference => [reference.identifier.range?.[0], reference.resolved] as const));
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

  const indexAt = (position: number) => program.body.findIndex(statement => statement.start <= position && position < statement.end);

  function report(name: string, position: number, end: number, line: number, kind: 'function' | 'external') {
    const diagnostic = {
      kind, functionName: name, position, end, line,
      raw: kind === 'external' ? `${name} works on strudel.cc only.` : `Unknown function: ${name}`,
    };
    const index = indexAt(position);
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
    if (!range || !loc || lowered.has(identifier) || Object.hasOwn(bindings, name) || name in globalThis) continue;
    report(name, range[0], range[1], loc.start.line, external.has(name) ? 'external' : 'function');
  }
  walk(program, node => {
    if (node.type !== 'MemberExpression' || lowered.has(node) || !isPattern(node.object)) return;
    const name = propertyName(node);
    if (!name || !node.property.loc || isLearningPatternProperty(name) || registered.has(name)) return;
    report(name, node.property.start, node.property.end, node.property.loc.start.line,
      external.has(name) ? 'external' : 'function');
  });

  if (unsupported.size) omitDependentStatements(references, lowered, indexAt, unsupported);
  const error = [...unknown.entries()].filter(([statement]) => !unsupported.has(statement))
    .sort(([a], [b]) => a - b)[0]?.[1];
  return { error, unsupported };
}
