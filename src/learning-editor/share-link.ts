import { code2hash } from '@strudel/core';

// A share link keeps the code in the URL fragment, which a browser never sends to a server.
const prefix = '#share=';
const voicesFlag = '&voices=1';

function encode(code: string) {
  const bytes = new TextEncoder().encode(code);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(text: string) {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, character => character.charCodeAt(0)));
}

/** `voicesSwapped` tells the opener that voices in the code were replaced by piano. */
export function shareUrl(base: string, code: string, voicesSwapped: boolean) {
  return `${base}${prefix}${encode(code)}${voicesSwapped ? voicesFlag : ''}`;
}

export type SharedCode = { code: string; voicesSwapped: boolean };

/** Returns undefined when the fragment is not a share link; `invalid` when it is one that cannot be read. */
export function readShareFragment(hash: string): SharedCode | 'invalid' | undefined {
  if (!hash.startsWith(prefix)) return undefined;
  const [payload, ...flags] = hash.slice(prefix.length).split('&');
  try {
    const code = decode(payload);
    if (!code.trim()) return 'invalid';
    return { code, voicesSwapped: flags.includes('voices=1') };
  } catch {
    return 'invalid';
  }
}

/** The address that opens the code on strudel.cc; the code travels in the fragment, as strudel.cc itself writes it. */
export function strudelCcUrl(code: string) {
  return `https://strudel.cc/#${code2hash(code)}`;
}
