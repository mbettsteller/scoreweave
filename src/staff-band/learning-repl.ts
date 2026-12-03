import { fast, Pattern, reify, silence, stack, type Hap } from '@strudel/core';

type Transform = (pattern: Pattern) => Pattern;
export type LearningPatternLine = { pattern: Pattern; line: number; statementIndex?: number };

export const defaultCps = 0.5;
export const learningReplNames = ['setcpm', 'setCpm', 'setcps', 'setCps', 'cpm', 'hush', 'all', 'each', 'getTime'];

export function createLearningRepl(getTime: () => number, initialCps: number) {
  let cps = initialCps;
  let anonymous = 0;
  const labelled = new Map<string, LearningPatternLine>();
  const labelStatements = new Set<number>();
  const allTransforms: Transform[] = [];
  let eachTransform: Transform | undefined;

  function transform(value: unknown): Transform {
    if (typeof value !== 'function') throw new TypeError('Expected a pattern transformation.');
    return value as Transform;
  }

  function setCps(value: unknown) {
    const speed = Number(value instanceof Pattern ? value.__pure : value);
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('Tempo must be a finite positive number.');
    cps = speed;
    return silence;
  }

  const setCpm = (value: unknown) => setCps(Number(value instanceof Pattern ? value.__pure : value) / 60);
  const patternCpm = (input: Pattern, tempo: unknown) => {
    const scale = 60 * cps;
    const amount = reify(tempo);
    return fast(amount.__pure === undefined ? amount.fmap(value => Number(value) / scale) : Number(amount.__pure) / scale, input);
  };
  const cpm = (tempo: unknown, pattern?: Pattern) => {
    return pattern === undefined ? (input: Pattern) => patternCpm(input, tempo) : patternCpm(pattern, tempo);
  };
  const bindings = {
    setcpm: setCpm, setCpm, setcps: setCps, setCps, cpm, getTime,
    hush() {
      labelled.clear();
      anonymous = 0;
      eachTransform = undefined;
      return silence;
    },
    all(value: unknown) {
      allTransforms.push(transform(value));
      return silence;
    },
    each(value: unknown) {
      eachTransform = transform(value);
      return silence;
    },
  };

  function label(pattern: Pattern, id: unknown, line: number, statementIndex?: number) {
    if (statementIndex !== undefined) labelStatements.add(statementIndex);
    if (typeof id !== 'string') throw new TypeError('id.includes is not a function');
    if (id.startsWith('_') || id.endsWith('_')) return silence;
    const key = id.includes('$') ? `${id}${anonymous++}` : id;
    labelled.set(key, { pattern, line, statementIndex });
    return pattern;
  }

  function resolve(value: unknown, line: number | undefined, statementIndex: number | undefined) {
    const solo = (id: string) => id.length > 1 && id.startsWith('S');
    const hasSolo = [...labelled.keys()].some(solo);
    const selected = [...labelled.entries()].filter(([id]) => !hasSolo || solo(id));
    const perLine = selected.map(([id, source]) => {
      const pattern = source.pattern.withState(state => state.setControls({ id }));
      return { ...source, pattern: eachTransform ? eachTransform(pattern) : pattern };
    });
    const applyAll = (pattern: Pattern) => allTransforms.reduce((stacked, apply) => apply(stacked), pattern);
    if (perLine.length === 0) {
      let pattern = value instanceof Pattern ? value : silence;
      if (eachTransform) pattern = eachTransform(pattern);
      pattern = applyAll(pattern);
      return line !== undefined && pattern !== silence ? [{ pattern, line, statementIndex }] : [];
    }
    if (allTransforms.length === 0) return perLine;
    const tags = perLine.map(() => Symbol());
    const pattern = applyAll(stack(...perLine.map((source, index) => source.pattern.tag(tags[index]))));
    const lineOf = (event: Hap) => Math.max(0, tags.findIndex(tag => event.hasTag(tag)));
    return perLine.map((source, index) => ({
      ...source, pattern: pattern.filterHaps(event => lineOf(event) === index),
    }));
  }

  return { bindings, label, labelStatements, resolve, patternCpm, get cps() { return cps; } };
}
