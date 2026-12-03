import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';

import type { compileReference as CompileReference } from './tools/learning-editor/compile-reference';

const kabelsalatSideEffects = {
  test: /\/node_modules\/@kabelsalat\/web\/dist\/index\.mjs$/,
  sideEffects: false,
  external: false,
};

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

function offlineAppShell(): Plugin {
  const worker = new URL('./src/offline/service-worker.js', import.meta.url);
  return {
    name: 'offline-app-shell',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [{ tag: 'script', attrs: { type: 'module', src: '/src/offline/register.ts' }, injectTo: 'body' }];
      },
    },
    writeBundle: {
      // Emit before the release inventory enumerates JavaScript files.
      order: 'pre',
      async handler({ dir }) {
        if (!dir) this.error('The service worker needs a static output directory.');
        const source = await readFile(worker, 'utf8');
        const files = await readdir(dir, { recursive: true, withFileTypes: true });
        const paths = files.filter(file => file.isFile())
          .map(file => relative(dir, join(file.parentPath, file.name)))
          .filter(path => path !== 'service-worker.js' && path !== 'release-javascript.json' && !path.startsWith(`sounds${sep}`))
          .sort();
        const hash = createHash('sha256').update(source);
        for (const path of paths) {
          hash.update(JSON.stringify(path)).update(createHash('sha256').update(await readFile(join(dir, path))).digest());
        }
        const revision = hash.digest('hex');
        const assets = paths.map(path => path.split(sep).map(encodeURIComponent).join('/'));
        await writeFile(join(dir, 'service-worker.js'), `const offlineBuild = ${JSON.stringify({ revision, assets })};\n${source}`);
      },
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
      // Bundle the same Strudel interpreter as the browser. The Node package entry for
      // Kabelsalat is CommonJS, so the probe also uses the browser's ESM resolution.
      const result = await build({
        configFile: false, publicDir: false, logLevel: 'silent',
        build: {
          write: false,
          lib: { entry: compiler, formats: ['es'] },
          rolldownOptions: { treeshake: { moduleSideEffects: [kabelsalatSideEffects] } },
        },
      });
      const output = Array.isArray(result) && result.length === 1 ? result[0] : result;
      if (!('output' in output)) this.error('The reference compiler must produce one ESM bundle.');
      const chunk = output.output.find(entry => entry.type === 'chunk');
      if (!chunk) this.error('The reference compiler bundle is missing.');
      const url = `data:text/javascript;base64,${Buffer.from(chunk.code).toString('base64')}`;
      const { compileReference } = await import(url) as { compileReference: typeof CompileReference };
      const reference = compileReference(JSON.parse(await readFile(source, 'utf8')));
      return `export const reference = ${JSON.stringify(reference)};`;
    },
  };
}

export default defineConfig({
  plugins: [namedWebAudioImports(), offlineAppShell(), releaseJavaScriptInventory(), learningEditorReference()],
  build: {
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: [kabelsalatSideEffects],
      },
    },
  },
});
