/** Adds lines after the existing code, separated by one blank line. Existing code is never replaced. */
export function appendCode(existing: string, lines: string) {
  const kept = existing.trimEnd();
  return kept === '' ? lines : `${kept}\n\n${lines}`;
}
