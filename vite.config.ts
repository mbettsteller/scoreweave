import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';

import { productName } from './src/product';

import type { compileReference as CompileReference } from './tools/learning-editor/compile-reference';

/** Pages that name the product write %PRODUCT_NAME%; the name itself lives in src/product.ts. */
function productNamePlaceholder(): Plugin {
  return {
    name: 'product-name-placeholder',
    transformIndexHtml: { order: 'pre', handler: html => html.replaceAll('%PRODUCT_NAME%', productName) },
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
          // The source archive is a download, not part of the offline app.
          .filter(path => !path.endsWith('.tar.gz'))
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

function git(...args: string[]) {
  try {
    return execFileSync('git', args, { encoding: 'buffer', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return undefined;
  }
}

/**
 * The commit this build runs: the release image passes it in; a build from a checkout reads HEAD.
 * Without either, the Source page says that no source is offered rather than naming a branch.
 */
function resolveSource() {
  const fromEnv = process.env.SCOREWEAVE_SOURCE_REVISION;
  if (fromEnv && !/^[0-9a-f]{40}$/.test(fromEnv)) {
    throw new Error('SCOREWEAVE_SOURCE_REVISION must be a full Git commit hash.');
  }
  const revision = fromEnv || git('rev-parse', 'HEAD')?.toString('utf8').trim() || '';
  if (!/^[0-9a-f]{40}$/.test(revision)) return { revision: '', archive: '', dirty: false };
  const name = `staffweave-${revision.slice(0, 12)}.tar.gz`;
  // Only a build from a checkout of that very commit can be flagged as modified.
  const dirty = !fromEnv && (git('status', '--porcelain', '--untracked-files=no')?.length ?? 0) > 0;
  return { revision, name, dirty, archive: name };
}
const source = resolveSource();

/** Serve the tracked files of the running commit next to the app, as source/<archive>. */
function sourceArchive(): Plugin {
  return {
    name: 'source-archive',
    apply: 'build',
    async generateBundle() {
      if (!source.revision) return;
      // The release image builds without .git, so tools/build-image hands in the archive it made.
      const supplied = process.env.SCOREWEAVE_SOURCE_ARCHIVE;
      let bytes: Buffer | undefined;
      if (supplied) {
        bytes = await readFile(supplied);
      } else {
        const tar = git('archive', '--format=tar', `--prefix=staffweave-${source.revision.slice(0, 12)}/`, source.revision);
        bytes = tar && gzipSync(tar, { level: 9 });
      }
      if (!bytes) this.error(`Cannot build the source archive for ${source.revision}. Build from a Git checkout of that commit.`);
      this.emitFile({ type: 'asset', fileName: `source/${source.archive}`, source: bytes });
    },
  };
}

export default defineConfig({
  define: {
    'import.meta.env.SCOREWEAVE_SOURCE_REVISION': JSON.stringify(source.revision),
    'import.meta.env.SCOREWEAVE_SOURCE_ARCHIVE': JSON.stringify(source.archive),
    'import.meta.env.SCOREWEAVE_SOURCE_DIRTY': JSON.stringify(String(source.dirty)),
  },
  build: {
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        source: fileURLToPath(new URL('./source/index.html', import.meta.url)),
      },
    },
  },
  plugins: [productNamePlaceholder(), offlineAppShell(), releaseJavaScriptInventory(), learningEditorReference(), sourceArchive()],
});
