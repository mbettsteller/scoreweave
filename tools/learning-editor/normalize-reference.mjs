import { readFile, writeFile } from 'node:fs/promises';

const input = process.argv[2];
if (!input) throw new Error('Pass the upstream Strudel doc.json path.');
const { docs } = JSON.parse(await readFile(input, 'utf8'));
const normalized = docs.map(({ name, description, examples, params, synonyms, tags }) => ({
  name,
  description,
  examples,
  params: params?.map(({ name, description, type, optional, defaultvalue }) => ({
    name, description, type, optional, defaultvalue,
  })),
  synonyms,
  tags,
}));
await writeFile(new URL('./strudel-reference.json', import.meta.url),
  '[\n' + normalized.map(entry => '  ' + JSON.stringify(entry)).join(',\n') + '\n]\n');
