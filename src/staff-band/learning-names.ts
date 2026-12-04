import { isControlName, Pattern } from '@strudel/core';
import type { AnyNode, Program } from 'acorn';
import { analyze, type Reference } from 'eslint-scope';
import excludedNames from '../../vendor/strudel/excluded-names.json' with { type: 'json' };
import { isLearningNode, isLearningPatternProperty, propertyName, walkLearningNodes } from './learning-expressions';
import type { LearningError } from './strudel';

const external = new Set(excludedNames);
// The transpiler rewrites K(...) into a worklet call before names are retained.
const rewrittenByTranspiler = new Set(['K']);
const patternFactories = new Set([
  'note', 'freq', 'n', 's', 'sound', 'stack', 'cat', 'slowcat', 'seq', 'sequence',
  'fastcat', 'mini', 'pure', 'h', 'm', 'tidal', 'mondo', 'reify', 'cpm',
]);
const inspections = new Set([
  'query', 'queryArc', 'firstCycle', 'firstCycleValues', 'showFirstCycle', 'toString', 'drawLine',
]);

function omitDependentStatements(
  references: Reference[],
  retainedNames: ReadonlySet<number>,
  indexAt: (position: number) => number,
  unsupported: Map<number, LearningError>,
) {
  type Dependency = { consumer: number; declarations: Set<number>; identifier: Reference['identifier'] };
  const callers = new Map<number, Dependency[]>();
  for (const { identifier, resolved } of references) {
    if (!resolved?.defs.length || !identifier.range || !retainedNames.has(identifier.range[0])) continue;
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
  program: Program, source: string, bindings: Readonly<Record<string, unknown>>, retainedNames: ReadonlySet<number>,
) {
  const analysis = analyze(program, { ecmaVersion: 2022, sourceType: 'script', impliedStrict: true, optimistic: true, ignoreEval: true });
  const unknown = new Map<number, LearningError>();
  const unsupported = new Map<number, LearningError>();
  const references = analysis.scopes.flatMap(scope => scope.references);
  const localReferences = new Map(references.filter(reference => reference.resolved)
    .map(reference => [reference.identifier.range?.[0], reference.resolved] as const));
  const methods = new Map<number, LearningError>();

  function isPattern(node: AnyNode, seen = new Set<AnyNode>()): boolean {
    if (seen.has(node)) return false;
    seen.add(node);
    switch (node.type) {
      case 'Identifier': {
        const local = localReferences.get(node.start);
        if (!local) return bindings[node.name] instanceof Pattern;
        const definition = local.defs.length === 1 ? local.defs[0] : undefined;
        const init = definition?.type === 'Variable' && definition.parent.kind === 'const' ? definition.node.init : undefined;
        return isLearningNode(init) && isPattern(init, seen);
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
    if (!range || !loc || !(retainedNames.has(range[0]) || rewrittenByTranspiler.has(name)) || Object.hasOwn(bindings, name) || name in globalThis) continue;
    report(name, range[0], range[1], loc.start.line, external.has(name) ? 'external' : 'function');
  }
  walkLearningNodes(program, node => {
    const access = node.type === 'CallExpression' ? node.callee : node;
    if (access.type !== 'MemberExpression') return;
    const name = propertyName(access);
    if (!retainedNames.has(access.property.start) && !(name && rewrittenByTranspiler.has(name)) || !isPattern(access.object)) return;
    if (!name || !access.property.loc || isLearningPatternProperty(name)) return;
    const { start, end, loc } = access.property;
    if (external.has(name)) {
      report(name, start, end, loc.start.line, 'external');
    } else if (node.type === 'CallExpression' && !node.optional && !access.optional) {
      // The receiver may acquire this method when the learner's earlier statements run.
      methods.set(start, { kind: 'function', functionName: name, position: start, end, line: loc.start.line,
        raw: 'Unknown function: ' + name });
    }
  });

  if (unsupported.size) omitDependentStatements(references, retainedNames, indexAt, unsupported);
  const error = [...unknown.entries()].filter(([statement]) => !unsupported.has(statement))
    .sort(([a], [b]) => a - b)[0]?.[1];
  return { error, unsupported, methods };
}
