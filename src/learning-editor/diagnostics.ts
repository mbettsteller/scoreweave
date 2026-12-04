import { tokenizer, type Token } from 'acorn';
import { learningFunctionNames } from '../staff-band/learning-expressions';
import type { LearningError, LearningLine } from '../staff-band/strudel';
import { voiceCodeNames } from '../voice-pictures';
import { soundMapNeedsNetwork } from './sound-sources';

export type EditorDiagnostic = {
  line?: number;
  position?: number;
  end?: number;
  severity: 'error' | 'warning';
  key: 'missingQuote' | 'missingBracket' | 'extraBracket' | 'missingDot' | 'miniCharacter'
    | 'unknownFunction' | 'externalFunction' | 'invalidNote' | 'germanNote' | 'unknownSound' | 'noSavedVoice' | 'voiceNotKept' | 'soundMapOffline'
    | 'shortLink' | 'invalidLink' | 'interruptedCode' | 'heavyPattern' | 'generic';
  detail?: string;
  suggestion?: string;
  raw?: string;
};

const bracketPairs = new Map([['(', ')'], ['[', ']'], ['{', '}'], ['${', '}']]);
const closingBrackets = new Set(bracketPairs.values());

function syntaxClue(source: string, position: number): Pick<EditorDiagnostic, 'line' | 'key' | 'detail'> | undefined {
  const tokens = tokenizer(source, { ecmaVersion: 2022, locations: true });
  const open: Token[] = [];
  let previous: Token | undefined;
  try {
    for (let token = tokens.getToken(); token.start <= position; token = tokens.getToken()) {
      const label = token.type.label;
      const top = open.at(-1);
      const closing = top && bracketPairs.get(top.type.label);
      const line = token.loc?.start.line;
      if (token.start === position) {
        if (previous?.end === token.start &&
          ((previous.type.label === 'string' && label === 'name') || (previous.type.label === 'name' && label === 'string'))) {
          return { line, key: 'missingQuote' };
        }
        if (closingBrackets.has(label) && !open.some(token => bracketPairs.get(token.type.label) === label)) {
          return { line, key: 'extraBracket', detail: label };
        }
        const nextLabel = label === 'name' && /^[$\w]+\s*:/.test(source.slice(token.start));
        if (closing && (label === 'eof' || nextLabel || closingBrackets.has(label) && label !== closing)) {
          return { line: top?.loc?.start.line, key: 'missingBracket', detail: closing };
        }
        if (previous?.type.label === ')' && label === 'name' && tokens.getToken().type.label === '(') {
          return { line, key: 'missingDot', detail: source.slice(token.start, token.end) };
        }
        return;
      }
      if (label === 'eof') return;
      if (bracketPairs.has(label)) open.push(token);
      if (label === closing) open.pop();
      previous = token;
    }
  } catch {
    // Acorn may be unable to tokenize as far as the reported position.
  }
}

function miniClue(raw: string): Pick<EditorDiagnostic, 'key' | 'detail'> | undefined {
  // The pinned Mini parser reports the unexpected character and expected delimiters.
  const found = raw.match(/ but ("(?:[^"\\]|\\.)*"|end of input) found\.$/)?.[1];
  if (!found) return;
  let character: string | undefined;
  try {
    character = found === 'end of input' ? undefined : JSON.parse(found);
  } catch {
    return;
  }
  if (!character || ['"', "'", ']', '>', '}'].includes(character)) {
    const expected = raw.slice(0, raw.lastIndexOf(' but '));
    const bracket = [']', '>', '}'].find(value => value !== character && expected.includes(`"${value}"`));
    if (bracket) return { key: 'missingBracket', detail: bracket };
  }
  if (character && [']', '>', '}'].includes(character)) return { key: 'extraBracket', detail: character };
  if (character) return { key: 'miniCharacter', detail: character };
}

function editDistance(word: string, candidate: string) {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: candidate.length + 1 }, (_, index) => index);
  for (let row = 1; row <= word.length; row++) {
    const current = [row];
    for (let column = 1; column <= candidate.length; column++) {
      let distance = Math.min(previous[column] + 1, current[column - 1] + 1,
        previous[column - 1] + Number(word[row - 1] !== candidate[column - 1]));
      if (row > 1 && column > 1 && word[row - 1] === candidate[column - 2] && word[row - 2] === candidate[column - 1]) {
        distance = Math.min(distance, beforePrevious[column - 2] + 1);
      }
      current.push(distance);
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[candidate.length];
}

function closestName(word: string, names: readonly string[]) {
  let best: string | undefined;
  let nearest = word.length < 5 ? 2 : 3;
  const lower = word.toLowerCase();
  for (const name of names) {
    if (Math.abs(name.length - word.length) >= nearest) continue;
    const distance = editDistance(lower, name.toLowerCase());
    if (distance < nearest) {
      best = name;
      nearest = distance;
    }
  }
  return best;
}

export function explainLearningError(error: LearningError, source: string): EditorDiagnostic {
  if (error.kind === 'density') return { line: error.line, key: 'heavyPattern', severity: 'warning' };
  const diagnosis = { line: error.line, severity: 'error' } as const;
  if (error.kind === 'external') {
    return { ...diagnosis, key: 'externalFunction', detail: error.functionName, position: error.position, end: error.end };
  }
  if (error.raw === soundMapNeedsNetwork) return { ...diagnosis, key: 'soundMapOffline' };
  if (error.kind === 'syntax' && /^Unterminated (?:string constant|template)/.test(error.raw)) {
    return { ...diagnosis, key: 'missingQuote' };
  }
  if (error.raw.startsWith('[mini] parse error')) {
    const clue = miniClue(error.raw);
    if (clue) return { ...diagnosis, ...clue };
  }
  if (error.kind === 'syntax' && error.position !== undefined && error.raw.startsWith('Unexpected token')) {
    const clue = syntaxClue(source, error.position);
    if (clue) return { ...diagnosis, ...clue };
  }
  if (error.functionName) {
    return { ...diagnosis, key: 'unknownFunction', detail: error.functionName, position: error.position, end: error.end,
      suggestion: closestName(error.functionName, learningFunctionNames) };
  }
  const note = error.raw.match(/^not a note: "(.*)"$/s)?.[1];
  if (note !== undefined) {
    const germanNote = note.match(/^h([#bsf]*-?\d*)$/i);
    if (germanNote) return { ...diagnosis, key: 'germanNote', detail: `b${germanNote[1]}` };
    return { ...diagnosis, key: 'invalidNote', detail: note };
  }
  return { ...diagnosis, key: 'generic', raw: error.raw };
}

export function explainSoundWarnings(patterns: readonly LearningLine[], names: readonly string[], voiceSaved = true,
  keptVoices?: ReadonlySet<string>) {
  const warnings = new Map<number, EditorDiagnostic>();
  const known = new Set(names);
  for (const { line, sounds } of patterns) {
    if (warnings.has(line)) continue;
    if (!voiceSaved && sounds.some(name => name.toLowerCase() === 'my_voice')) {
      warnings.set(line, { line, severity: 'warning', key: 'noSavedVoice' });
      continue;
    }
    const unkept = keptVoices && sounds.find(name => voiceCodeNames.includes(name.toLowerCase()) && !keptVoices.has(name.toLowerCase()));
    if (unkept !== undefined) {
      warnings.set(line, { line, severity: 'warning', key: 'voiceNotKept', detail: unkept.toLowerCase() });
      continue;
    }
    const lineSounds = sounds.map(name => name.toLowerCase());
    const unknown = sounds.find((name, index) => !known.has(lineSounds[index])
      && !lineSounds.some(candidate => candidate.endsWith(`_${lineSounds[index]}`) && known.has(candidate)));
    if (unknown !== undefined) {
      warnings.set(line, { line, severity: 'warning', key: 'unknownSound', detail: unknown,
        suggestion: closestName(unknown, names) });
    }
  }
  return warnings;
}
