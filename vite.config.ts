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

export default defineConfig({
  plugins: [namedWebAudioImports()],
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
