import { readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function namedWebAudioImports(): Plugin {
  const webAudioEntry = /\/node_modules\/@strudel\/webaudio\/dist\/index\.mjs$/;
  const namespaceImport = 'import * as Q from "@strudel/core";';
  const bindings = 'const { Pattern: $e, logger: k, repl: je } = Q;';
  const namedImport = 'import { Pattern as $e, logger as k, repl as je } from "@strudel/core";';

  return {
    name: 'strudel-webaudio-named-imports',
    apply: 'build',
    transform(code, id) {
      if (!webAudioEntry.test(id)) return;
      if (code.split(namespaceImport).length !== 2 || code.split(bindings).length !== 2) {
        this.error('Expected the pinned Strudel WebAudio namespace import and destructuring exactly once.');
      }
      return { code: code.replace(namespaceImport, namedImport).replace(bindings, ''), map: null };
    },
    generateBundle() {
      if (!Array.from(this.getModuleIds()).some(id => webAudioEntry.test(id))) {
        this.error('The pinned Strudel WebAudio entry is missing from the build.');
      }
    },
  };
}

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

export default defineConfig({
  plugins: [namedWebAudioImports(), releaseJavaScriptInventory()],
  build: {
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: [{
          test: /\/node_modules\/@kabelsalat\/web\/dist\/index\.mjs$/,
          sideEffects: false,
          external: false,
        }],
      },
    },
  },
});
