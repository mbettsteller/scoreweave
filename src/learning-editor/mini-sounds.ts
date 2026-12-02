import { mini2ast } from '@strudel/mini';

type MiniNode =
  | { type_: 'atom'; source_: string; location_: { start: { offset: number }; end: { offset: number } } }
  | { type_: 'element'; source_: MiniNode; options_: { ops: { type_: string }[] } }
  | { type_: 'pattern'; source_: MiniNode[] };

function soundAtoms(node: MiniNode): Extract<MiniNode, { type_: 'atom' }>[] {
  if (node.type_ === 'atom') return [node];
  if (node.type_ === 'pattern') return node.source_.flatMap(soundAtoms);
  // A range generates values with no individual source tokens to edit.
  if (node.options_.ops.some(op => op.type_ === 'range')) throw new Error('Cannot split a range of sounds');
  return soundAtoms(node.source_);
}

// The parser includes surrounding whitespace in some atom locations.
export function miniSoundRanges(quoted: string) {
  return soundAtoms(mini2ast(quoted) as MiniNode).flatMap(({ source_: sound, location_: { start, end } }) => {
    if (sound === '~' || sound === '-') return [];
    const index = quoted.slice(start.offset, end.offset).indexOf(sound);
    if (index < 0) throw new Error('Cannot locate a sound token');
    const from = start.offset + index;
    return [{ sound, from, to: from + sound.length }];
  });
}
