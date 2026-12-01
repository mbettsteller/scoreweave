declare module '@strudel/core' {
  import type Fraction from 'fraction.js';

  interface TimeSpan {
    readonly begin: Fraction;
    readonly end: Fraction;
  }

  export interface Hap {
    readonly value: unknown;
    withValue(transform: (value: Record<string, unknown>) => Record<string, unknown>): Hap;
    hasOnset(): this is Hap & { readonly whole: TimeSpan };
    hasTag(tag: string): boolean | undefined;
    readonly whole: TimeSpan | undefined;
  }

  export class Pattern {
    note(): Pattern;
    s(sound: string): Pattern;
    gain(level: number): Pattern;
    queryArc(begin: number, end: number): Hap[];
    tag(id: string): Pattern;
    staff(): Pattern;
    _staff(id: string): Pattern;
    p?: (label: string) => Pattern;
  }

  export const rand: Pattern;
  export const silence: Pattern;
  export function tokenizeNote(note: string): [] | [step: string, accidental: string, octave: number | undefined];
  export function noteToMidi(note: string): number;
  export function freqToMidi(frequency: number): number;
  export function note(pattern: Pattern): Pattern;
  export function freq(pattern: Pattern): Pattern;
  export function n(pattern: Pattern): Pattern;
  export function s(pattern: Pattern): Pattern;
  export function sound(pattern: Pattern): Pattern;
  export function stack(...patterns: Pattern[]): Pattern;
}

declare module '@strudel/mini' {
  import type { Pattern } from '@strudel/core';
  export function mini(source: string): Pattern;
  export function m(source: string, offset: number): Pattern;
}

declare module '@strudel/transpiler' {
  export interface Widget {
    to: number;
    index: number;
    type: string;
    id?: string;
  }

  export function getWidgetID(widget: Widget): string;
  export function registerWidgetType(type: string): void;
  export function transpiler(source: string, options?: { id?: string; emitMiniLocations?: boolean }): {
    output: string;
    widgets: Widget[];
  };
}

declare module '@strudel/webaudio' {
  import type { Hap } from '@strudel/core';
  export function getAudioContext(): AudioContext;
  export function getSuperdoughAudioController(): {
    getOrbit(index: number, channels: number[]): { output: GainNode };
  };
  export function resetGlobalEffects(): void;
  export function registerSampleSource(sound: string, bank: string[] | Record<string, string[]>): void;
  export function getSampleInfo(value: unknown, bank: Record<string, string[]>): { url: string };
  export function getSampleBuffer(value: unknown, bank: Record<string, string[]>): Promise<{ buffer: AudioBuffer; playbackRate: number }>;
  export function webaudioOutput(
    hap: Hap,
    deadline: number,
    duration: number,
    cyclesPerSecond: number,
    audioTime: number,
  ): Promise<unknown>;
}
