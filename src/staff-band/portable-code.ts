// App-generated Strudel code uses fixed note and sound tokens inside strings.
export function portableStrudelCode(source: string) {
  return source
    .replaceAll('.s("my_voice")', '.s("piano")')
    .replace(/\.(_?)staff(?=\s*\()/g, '.$1pianoroll');
}
