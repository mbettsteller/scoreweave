// Copied into the pinned upstream archive and run in its own Node/Vitest process.
// The upstream Vite config resolves audio worklet imports. The snapshot test's
// identity stubs are never loaded here.
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import * as core from '@strudel/core';
import * as audio from '@strudel/webaudio';
import { transpiler } from '@strudel/transpiler';

test('queries the actual REPL for documented snapshot differences', async () => {
  const { baseCps, cases, samplePath, resultsPath } = JSON.parse(
    readFileSync(process.env.SCOREWEAVE_REPL_REQUESTS, 'utf8'),
  );

  const modules = await core.evalScope(
    core, audio, import('@strudel/mini'), import('@strudel/tonal'), import('@strudel/edo'), import('@strudel/xen'),
  );
  if (modules.length !== 6) throw new Error('The upstream REPL oracle could not load its evaluation modules.');

  const wav = readFileSync(samplePath);
  const sampleBase = 'https://raw.githubusercontent.com/tidalcycles/dirt-samples/main/';
  globalThis.fetch = async input => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === sampleBase + 'strudel.json') return Response.json({ _base: sampleBase, sax: ['sax.wav'] });
    if (url === sampleBase + 'sax.wav') return new Response(wav);
    throw new Error(`Unexpected upstream REPL fetch: ${url}`);
  };
  audio.setAudioContext({
    state: 'running',
    createBufferSource: () => ({ playbackRate: { value: 1 } }),
    decodeAudioData: async bytes => {
      const header = new DataView(bytes);
      return { duration: header.getUint32(40, true) / header.getUint32(28, true) };
    },
  });
  // The website REPL has its default sounds loaded before evaluation.
  await audio.samples('github:tidalcycles/dirt-samples');

  const results = {};
  for (const { title, source, cycles } of cases) {
    const repl = core.repl({ transpiler, getTime: () => 0 });
    repl.setCps(baseCps);
    const pattern = await repl.evaluate(source, false);
    if (!pattern) throw new Error(`Upstream REPL could not evaluate ${title}`, { cause: repl.state.evalError });
    results[title] = pattern.sortHapsByPart().queryArc(0, cycles, { _cps: repl.scheduler.cps }).map(hap => hap.show(true));
    core.useRNG('legacy');
    core.setDefaultJoin('in');
  }
  writeFileSync(resultsPath, JSON.stringify(results) + '\n');
});
