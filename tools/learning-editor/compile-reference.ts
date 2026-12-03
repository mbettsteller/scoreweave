import { getControlName, setDefaultJoin } from '@strudel/core';
import { beginnerFunctions } from '../../src/learning-editor/beginner-help';
import type { ReferenceEntry } from '../../src/learning-editor/reference-types';
import { canPlayEditorSoundOffline, editorEventSound } from '../../src/learning-editor/sound-names';
import { isLearningCallable, learningFunctionNames } from '../../src/staff-band/learning-expressions';
import { evaluateLearningCode } from '../../src/staff-band/strudel';
import { offlineExamples } from './offline-examples';

type Doclet = {
  name: string;
  description?: string;
  examples?: string[];
  tags?: unknown[];
  synonyms?: string[];
};

const entities = new Map([
  ['amp', '&'], ['apos', "'"], ['gt', '>'], ['lt', '<'], ['nbsp', ' '], ['quot', '"'],
]);

function plainText(html: string) {
  return html.replace(/<\/p>\s*[\s\S]*/, '').replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original: string, entity: string) => {
      if (!entity.startsWith('#')) return entities.get(entity) ?? original;
      const hex = entity[1].toLowerCase() === 'x';
      const codePoint = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : original;
    }).replace(/\s+/g, ' ').trim();
}

function canPreview(source: string) {
  // Each reference example starts at the upstream default alignment.
  setDefaultJoin('in');
  const result = evaluateLearningCode(source);
  if (!result.ok || !result.patterns.length) return false;
  try {
    const end = Math.min(2, 5 * result.cps);
    const events = result.patterns.flatMap(({ pattern }) => pattern.queryArc(0, end, { _cps: result.cps }))
      .filter(event => event.hasOnset()).map(event => event.value as Record<string, unknown>);
    return events.some(value => value.gain !== 0 && value.velocity !== 0)
      && events.every(value => canPlayEditorSoundOffline(editorEventSound(value)));
  } catch {
    return false;
  }
}

const lfoControls = {
  shape: '"<sine square>"', skew: '"<0.25 0.75>"', dc: '"<0 1>"',
  rate: '"<1 4>"', sync: '"<2 4>"', depth: '"<0 4>"',
};

function filterExample(name: string) {
  const match = /^(bp|hp|lp)(shape|skew|dc|rate|sync|depth)$/.exec(name);
  if (!match) return;
  const [, filter, control] = match;
  const base = `note("c3 e3 g3 c4").s("sawtooth").${filter}f(600)`;
  const lfo = control === 'rate' || control === 'sync' ? `${filter}depth(4)` : `${filter}rate(4)`;
  return `${base}.${lfo}.${name}(${lfoControls[control as keyof typeof lfoControls]})`;
}

export function compileReference(doclets: readonly Doclet[]): ReferenceEntry[] {
  const documented = new Map<string, Doclet>();
  for (const doclet of doclets) {
    if (!doclet.description) continue;
    const previous = documented.get(doclet.name);
    if (!previous || !previous.examples?.length && doclet.examples?.length) documented.set(doclet.name, doclet);
  }
  const aliases = new Map<string, Doclet>();
  for (const doclet of documented.values()) for (const synonym of doclet.synonyms ?? []) aliases.set(synonym, doclet);

  const registeredControls = new Map(Array.from(documented.values(), doclet => [getControlName(doclet.name), doclet]));
  const selected = new Map<Doclet, string[]>();
  for (const name of new Set([...documented.keys(), ...aliases.keys(), ...learningFunctionNames])) {
    if (!isLearningCallable(name)) continue;
    const doclet = documented.get(name) ?? aliases.get(name) ?? registeredControls.get(getControlName(name));
    if (!doclet) continue;
    const names = selected.get(doclet) ?? [];
    names.push(name);
    selected.set(doclet, names);
  }

  for (const [name, { example }] of Object.entries(beginnerFunctions)) {
    if (!canPreview(example)) throw new Error(`The approved ${name} example cannot play in the offline editor.`);
  }

  return Array.from(selected, ([doclet, names]) => {
    const examples = doclet.examples ?? [];
    const authored = Object.hasOwn(offlineExamples, doclet.name) ? offlineExamples[doclet.name] : undefined;
    // Keep an authored demonstration when the wider registry makes other examples playable.
    const preview = authored && canPreview(authored) ? authored : examples.find(canPreview);
    const alternate = authored ?? filterExample(doclet.name);
    if (!preview && alternate && !canPreview(alternate)) {
      throw new Error(`The offline reference example for ${doclet.name} could not play.`);
    }
    return {
      name: doclet.name,
      names,
      description: plainText(doclet.description ?? ''),
      categories: doclet.tags?.filter(tag => typeof tag === 'string') ?? [],
      examples,
      preview: preview ?? alternate,
    };
  });
}
