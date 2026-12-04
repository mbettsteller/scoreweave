import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ScoreWeave does not ship the Kabelsalat generic-processor worklet or the Dough engine
// (dough.wasm and its worklet). Their DSP blocks follow NoiseCraft code of unclear
// licence. Strudel names that only exist for these engines stay recognised, so the
// editor can say that they work on strudel.cc only.
export const dspExcludedNames = ['K', 'dough', 'initDough', 'doughOutput'];

function between(source, from, to, file) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + 1);
  if (start < 0 || end < 0) throw new Error(`The pinned source changed in ${file}.`);
  return [start, end];
}

function replaceOnce(source, before, after, file) {
  if (source.split(before).length !== 2) throw new Error(`The pinned source changed in ${file}.`);
  return source.replace(before, after);
}

const kabelsalatStub = `// ScoreWeave does not ship Kabelsalat's sound engine. The editor reports K() as
// working on strudel.cc only. See THIRD_PARTY_NOTICES.md.
export {};
`;

// Rewrite the built entry points in place. Pass the staged or vendored package root.
export function excludeNoiseCraftDsp(root) {
  writeFileSync(join(root, 'kabelsalat/index.mjs'), kabelsalatStub);

  const file = join(root, 'dough/index.mjs');
  let source = readFileSync(file, 'utf8');
  let [start, end] = between(source, 'const BLOCK_SIZE = 128;', '/*\nconst hap2dough', file);
  source = source.slice(0, start) + source.slice(end);
  [start, end] = between(source, 'const wasm = "data:application/wasm;base64,', 'const { group } =', file);
  source = source.slice(0, start) + source.slice(end);
  // Leave the sample map loader and the controls. initDough(), dough() and their documentation go.
  [start, end] = between(source, 'let D;\n', 'export {', file);
  source = source.slice(0, start) + source.slice(end);
  source = replaceOnce(source, 'export { dough, doughOutput, glide, group, groupmod, hap2dough, initDough, voices };',
    'export { glide, group, groupmod, hap2dough, voices };', file);
  writeFileSync(file, source);
}
