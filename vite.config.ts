import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';

import type { compileReference as CompileReference } from './tools/learning-editor/compile-reference';

function releaseJavaScriptInventory(): Plugin {
  return {
    name: 'release-javascript-inventory',
    apply: 'build',
    async writeBundle({ dir }) {
      if (!dir) this.error('The release needs a static output directory.');
      // Inspect the final files so public assets, lazy chunks and worklets are all covered.
      const files = await readdir(dir, { recursive: true, withFileTypes: true });
      const paths = files
        .filter(file => file.isFile() && /\.(?:js|mjs|cjs)$/i.test(file.name))
        .map(file => relative(dir, join(file.parentPath, file.name)).split(sep).map(encodeURIComponent).join('/'))
        .sort();
      await writeFile(join(dir, 'release-javascript.json'), JSON.stringify(paths.map(path => '/' + path)) + '\n');
    },
  };
}

function learningEditorReference(): Plugin {
  const moduleId = 'virtual:learning-editor-reference';
  const resolvedId = '\0' + moduleId;
  const source = fileURLToPath(new URL('./tools/learning-editor/strudel-reference.json', import.meta.url));
  const compiler = fileURLToPath(new URL('./tools/learning-editor/compile-reference.ts', import.meta.url));
  return {
    name: 'learning-editor-reference',
    resolveId(id) { return id === moduleId ? resolvedId : undefined; },
    async load(id) {
      if (id !== resolvedId) return;
      this.addWatchFile(source);
      this.addWatchFile(compiler);
      // The reference runs in Node with the same pinned packages as the browser.
      const result = await build({
        configFile: false, publicDir: false, logLevel: 'silent',
        build: {
          write: false,
          lib: { entry: compiler, formats: ['es'] },
          rolldownOptions: { output: { codeSplitting: false } },
        },
      });
      const output = Array.isArray(result) && result.length === 1 ? result[0] : result;
      if (!('output' in output)) this.error('The reference compiler must produce one ESM bundle.');
      const chunk = output.output.find(entry => entry.type === 'chunk');
      if (!chunk) this.error('The reference compiler bundle is missing.');
      const url = `data:text/javascript;base64,${Buffer.from(chunk.code).toString('base64')}`;
      const { compileReference } = await import(url) as { compileReference: typeof CompileReference };
      let reference: ReturnType<typeof CompileReference>;
      try {
        reference = compileReference(JSON.parse(await readFile(source, 'utf8')));
      } catch (error) {
        this.error(error instanceof Error ? error.message : String(error));
      }
      return `export const reference = ${JSON.stringify(reference)};`;
    },
  };
}

export default defineConfig({
  plugins: [releaseJavaScriptInventory(), learningEditorReference()],
});
