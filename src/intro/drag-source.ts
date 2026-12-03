import { writtenPitchToken, type WrittenPitch } from '../naming';

/** Use the absolute, half-open Mini Notation range for this note in the current evaluation. */
export function rewriteDraggedNote(
  source: string,
  [from, to]: readonly [number, number],
  original: WrittenPitch,
  replacement: WrittenPitch,
): string {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > source.length || from >= to) {
    return source;
  }

  const originalToken = writtenPitchToken(original);
  const replacementToken = writtenPitchToken(replacement);
  if (originalToken === replacementToken || source.slice(from, to) !== originalToken) return source;

  return source.slice(0, from) + replacementToken + source.slice(to);
}
