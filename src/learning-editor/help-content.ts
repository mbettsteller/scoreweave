import { reference } from 'virtual:learning-editor-reference';
import { pitchName } from '../naming';
import type { en } from '../locales/en';
import { readPitch } from '../staff-band/reading';
import { beginnerFunctions, beginnerHelp } from './beginner-help';
import { editorSoundExample } from './sounds';

type HelpKind = 'function' | 'sound' | 'note';
export type HelpWord = { kind: HelpKind; name: string };
export type HelpEntry = HelpWord & { description: string; example?: string; referenceExample?: string; language?: 'en'; alternatives: readonly HelpWord[] };
type HelpLabels = typeof en.learningEditor.help;

const functions = (...names: string[]): HelpWord[] => names.map(name => ({ kind: 'function', name }));
const sounds = (...names: string[]): HelpWord[] => names.map(name => ({ kind: 'sound', name }));
const relatedSounds = {
  bd: sounds('sd', 'hh', 'cp'),
  sd: sounds('bd', 'hh', 'cp'),
  hh: sounds('bd', 'sd', 'cp'),
  cp: sounds('bd', 'sd', 'hh'),
  marimba: sounds('piano', 'triangle'),
  piano: sounds('marimba', 'triangle'),
  triangle: sounds('sine', 'square', 'sawtooth'),
  sine: sounds('triangle', 'square', 'sawtooth'),
  square: sounds('triangle', 'sine', 'sawtooth'),
  sawtooth: sounds('triangle', 'sine', 'square'),
} satisfies Record<keyof HelpLabels['sounds'], readonly HelpWord[]>;

const referenceByName = new Map(reference.flatMap(entry => entry.names.map(name => [name, entry] as const)));

const referenceAlternatives = new Map(reference.map(entry => {
  const category = entry.categories.find(category => category !== 'superdough') ?? entry.categories[0];
  const related = category ? reference.filter(candidate => candidate !== entry && candidate.categories.includes(category)) : [];
  const names = related.sort((a, b) => Number(Object.hasOwn(beginnerFunctions, b.name)) - Number(Object.hasOwn(beginnerFunctions, a.name)))
    .slice(0, 3).map(candidate => candidate.names.includes(candidate.name) ? candidate.name : candidate.names[0]);
  return [entry, functions(...(names.length ? names : ['s', 'note'].filter(name => name !== entry.name)))] as const;
}));

export function helpForWord(word: HelpWord, language: string, labels: HelpLabels): HelpEntry | undefined {
  if (word.kind === 'function') {
    const reference = referenceByName.get(word.name);
    const entry = beginnerHelp(word.name, language) ?? beginnerHelp(reference?.name ?? '', language);
    if (entry) return { ...word, ...entry, example: reference?.preview ?? entry.example, alternatives: functions(...entry.alternatives) };
    if (reference) return {
      ...word,
      description: reference.description,
      language: 'en',
      example: reference.preview,
      referenceExample: reference.preview ?? reference.examples[0],
      alternatives: referenceAlternatives.get(reference) ?? [],
    };
  } else if (word.kind === 'sound') {
    const example = editorSoundExample(word.name);
    if (!example) return;
    const normalized = word.name.toLowerCase();
    const sound = normalized === 'saw' ? 'sawtooth' : normalized;
    if (!Object.hasOwn(labels.sounds, sound)) return;
    const key = sound as keyof HelpLabels['sounds'];
    return { ...word, description: labels.sounds[key], example, alternatives: relatedSounds[key] };
  } else {
    const pitch = readPitch({ note: word.name })?.written;
    if (!pitch) return;
    return {
      ...word,
      description: labels.note(pitchName(pitch, language)),
      example: `note("${word.name}")`,
      alternatives: functions('note', 'scale'),
    };
  }
}
