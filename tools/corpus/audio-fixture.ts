import * as audio from '@strudel/webaudio';
import { pcmWav } from '../../src/wav';

const sampleRate = 8000;
export const corpusSaxWav = pcmWav(new Float32Array(sampleRate), sampleRate);

class CorpusAudioContext {
  readonly currentTime = 0;
  readonly sampleRate = sampleRate;
  readonly destination = {};
  readonly audioWorklet = { async addModule() {} };
  state = 'running';

  async resume() {}
  async close() { this.state = 'closed'; }
  createBufferSource() { return { buffer: null, playbackRate: { value: 1 } }; }

  async decodeAudioData(bytes: ArrayBuffer) {
    const wav = new DataView(bytes);
    return { duration: wav.getUint32(40, true) / wav.getUint32(28, true) };
  }
}

class CorpusConstantSource {
  readonly offset = { value: 0 };
  connect() {}
  start() {}
}

class CorpusAudioWorklet {
  readonly port = {
    onmessage: undefined as ((event: MessageEvent) => void) | undefined,
    postMessage: () => queueMicrotask(() => {
      // Acknowledge Dough's worklet initialization without starting any rendering.
      this.port.onmessage?.(new MessageEvent('message', {
        data: {
          ready: true, sampleRate,
          mirror: { frame: 0, framebuffer: 4, framebuffer_length: 0, context_offset: 8, pcm: 16 },
        },
      }));
    }),
  };
  connect() {}
}

export function installCorpusAudio() {
  const environment = { AudioContext: CorpusAudioContext, ConstantSourceNode: CorpusConstantSource, AudioWorkletNode: CorpusAudioWorklet };
  const previous = new Map(Object.keys(environment).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(environment)) {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }

  const fetchReal = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input, 'http://scoreweave.test');
    if (url.protocol === 'data:') return fetchReal(input, options);
    const path = url.origin === 'https://raw.githubusercontent.com' ? url.pathname
      : url.pathname.replace(/^\/sounds\/raw\.githubusercontent\.com\//, '/');
    if (path === '/tidalcycles/dirt-samples/main/strudel.json') {
      return Response.json({ _base: 'https://raw.githubusercontent.com/tidalcycles/dirt-samples/main/', sax: ['sax.wav'] });
    }
    if (path === '/tidalcycles/dirt-samples/main/sax.wav') return new Response(corpusSaxWav);
    if (path.endsWith('/strudel.json')) return Response.json({});
    throw new Error(`Unexpected Staffweave corpus fetch: ${url.href}`);
  };
  return () => {
    Reflect.get(audio, 'setAudioContext')(undefined);
    globalThis.fetch = fetchReal;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}
