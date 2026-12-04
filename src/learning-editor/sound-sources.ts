import { aliasBank, registerSampleSource, type SampleBank } from '@strudel/webaudio';

export const soundfontRoot = 'https://felixroos.github.io/webaudiofontdata/sound';
export const soundMapNeedsNetwork = 'The sound map needs a network connection.';

const soundHosts = new Set(['strudel.b-cdn.net', 'felixroos.github.io', 'raw.githubusercontent.com', 'shabda.ndre.gr']);

type SoundSource = string | string[] | Record<string, string | string[]>;
type SampleMap = Record<string, SoundSource> & { _base?: string };
type SampleOptions = { prebake?: boolean; tag?: string; frameLen?: number };
export type SoundNotice = 'loading' | 'outside' | 'offline' | 'failed' | 'graph';
export type ReportSoundNotice = (notice: SoundNotice, detail: string) => void;

function resolveSpecialSource(source: string, filename = '') {
  if (source.startsWith('bubo:')) source = `github:Bubobubobubobubo/dough-${source.slice(5)}`;
  if (source.startsWith('github:')) {
    const [owner, repo = 'samples', branch = 'main', ...path] = source.slice(7).replace(/\/$/, '').split('/');
    return `https://raw.githubusercontent.com/${[owner, repo, branch, ...path, filename].join('/')}`;
  }
  if (source.startsWith('shabda:')) {
    return `https://shabda.ndre.gr/${source.slice(7)}.json?strudel=1`;
  }
  if (source.startsWith('shabda/speech')) {
    const [params, words] = source.slice('shabda/speech'.length).replace(/^\//, '').split(':');
    const [language = 'en-GB', gender = 'f'] = params ? params.split('/') : [];
    return `https://shabda.ndre.gr/speech/${words}.json?gender=${gender}&language=${language}&strudel=1'`;
  }
  return source;
}

function originBase() {
  return typeof document === 'undefined' ? 'http://localhost/' : document.baseURI;
}

export function routeSoundURL(url: URL) {
  if (url.protocol === 'https:' && !url.port && !url.username && !url.password && soundHosts.has(url.hostname)) {
    return `/sounds/${url.hostname}${url.pathname}${url.search}`;
  }
  return url.href;
}

function mappedURL(source: string, base: string | URL, report?: ReportSoundNotice, sameOriginOnly = false) {
  const url = new URL(source, base);
  const target = routeSoundURL(url);
  if (target === url.href && /^https?:/.test(url.protocol) && url.origin !== new URL(originBase()).origin) {
    if (sameOriginOnly) throw new Error(`The default sound host ${url.hostname} is outside the sound route.`);
    report?.('outside', url.hostname);
  }
  return target;
}

async function sourceJson(source: URL, report?: ReportSoundNotice) {
  const response = await fetch(mappedURL(source.href, originBase(), report)).catch(error => {
    if (globalThis.navigator?.onLine === false) throw new Error(soundMapNeedsNetwork);
    throw error;
  });
  if (response.headers.get('X-ScoreWeave-Sound-Status') === 'needs-network') {
    throw new Error(soundMapNeedsNetwork);
  }
  if (!response.ok) throw new Error(`Could not load ${source.pathname} (${response.status}).`);
  return await response.json();
}

function samplesAt(source: string | string[], base: URL, report?: ReportSoundNotice, sameOriginOnly?: boolean) {
  return [source].flat().map(file => mappedURL(resolveSpecialSource(file.replaceAll('#', '%23')), base, report, sameOriginOnly));
}

async function registerEditorSamples(
  source: string | SampleMap,
  base: string | undefined,
  options: SampleOptions | undefined,
  { report, isCurrent = () => true, sameOriginOnly }: {
    report?: ReportSoundNotice;
    isCurrent?: () => boolean;
    sameOriginOnly?: boolean;
  },
) {
  const providedURL = typeof source === 'string' ? new URL(resolveSpecialSource(source, 'strudel.json'), originBase()) : undefined;
  const map: SampleMap = providedURL ? await sourceJson(providedURL, report) : source;
  if (!isCurrent()) return;
  if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error('Expected a sound map.');
  const origin = new URL('.', providedURL && /^https?:$/.test(providedURL.protocol) ? providedURL : originBase());
  let directory = new URL(resolveSpecialSource(base || map._base || ''), origin);
  for (const [sound, files] of Object.entries(map)) {
    if (sound === '_base') continue;
    if (typeof files === 'object' && !Array.isArray(files) && typeof files._base === 'string') {
      directory = new URL(resolveSpecialSource(files._base), origin);
    }
    const bank: SampleBank = typeof files === 'string' || Array.isArray(files)
      ? samplesAt(files, directory, report, sameOriginOnly)
      : Object.fromEntries(Object.entries(files).filter(([pitch]) => pitch !== '_base')
        .map(([pitch, variants]) => [pitch, samplesAt(variants, directory, report, sameOriginOnly)]));
    registerSampleSource(sound, bank, options ?? {});
  }
}

export function registerPrebakeSamples(source: string | SampleMap, base: string, options: SampleOptions) {
  return registerEditorSamples(source, base, options, { sameOriginOnly: true });
}

export function createEditorSampleBindings(report?: ReportSoundNotice, isCurrent = () => true) {
  return {
    samples: (source: string | SampleMap, base?: string, options?: SampleOptions) =>
      registerEditorSamples(source, base, options, { report, isCurrent }),
    async aliasBank(aliases: string | Record<string, string | string[]>, names?: string | string[]) {
      if (!isCurrent()) return;
      if (typeof aliases !== 'string') return aliasBank(aliases);
      if (names !== undefined) return aliasBank(aliases, names);
      const url = new URL(resolveSpecialSource(aliases, 'strudel.json'), originBase());
      const map = await sourceJson(url, report);
      if (isCurrent()) return aliasBank(map);
    },
  };
}
