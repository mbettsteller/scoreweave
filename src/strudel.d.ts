declare module '@strudel/core' {
  import type Fraction from 'fraction.js';

  interface TimeSpan {
    readonly begin: Fraction;
    readonly end: Fraction;
  }

  export interface Hap {
    readonly value: unknown;
    readonly context: { locations?: readonly { start: number; end: number }[] };
    withValue(transform: (value: Record<string, unknown>) => Record<string, unknown>): Hap;
    hasOnset(): this is Hap & { readonly whole: TimeSpan };
    hasTag(tag: string | symbol): boolean | undefined;
    readonly whole: TimeSpan | undefined;
  }

  export class Pattern {
    readonly __pure?: unknown;
    fmap(transform: (value: unknown) => unknown): Pattern;
    filterHaps(predicate: (event: Hap) => boolean): Pattern;
    withState(transform: (state: PatternState) => PatternState): Pattern;
    note(): Pattern;
    s(sound: string): Pattern;
    gain(level: number): Pattern;
    queryArc(begin: number, end: number, state?: { _cps: number }): Hap[];
    tag(id: string | symbol): Pattern;
    analyze(id: string): Pattern;
    staff(): Pattern;
    _staff(id: string): Pattern;
    _pianoroll?: (id: string) => Pattern;
    p?: (label: string) => Pattern;
  }
  interface PatternState {
    setControls(controls: Record<string, unknown>): PatternState;
  }

  export const rand: Pattern;
  export const silence: Pattern;
  export const sine: Pattern, saw: Pattern, square: Pattern, tri: Pattern, perlin: Pattern;
  export const controls: Record<string, unknown>;
  export const strudelScope: Record<string, unknown>;
  export function registerControl(name: string): Record<string, (value: unknown) => Pattern>;
  export function hash2code(hash: string): string;
  export function code2hash(code: string): string;
  export function setDefaultJoin(alignment: string): void;
  type PatternFunction = (...args: unknown[]) => Pattern;
  export const add: PatternFunction, arp: PatternFunction, beat: PatternFunction, chord: PatternFunction, chunk: PatternFunction,
    compress: PatternFunction, degrade: PatternFunction, degradeBy: PatternFunction, div: PatternFunction,
    early: PatternFunction, echo: PatternFunction, euclid: PatternFunction, euclidRot: PatternFunction,
    fit: PatternFunction, hurry: PatternFunction, inside: PatternFunction, iter: PatternFunction,
    iterBack: PatternFunction, jux: PatternFunction, juxBy: PatternFunction, late: PatternFunction,
    mask: PatternFunction, mod: PatternFunction, mul: PatternFunction, never: PatternFunction,
    off: PatternFunction, often: PatternFunction, outside: PatternFunction, pace: PatternFunction,
    palindrome: PatternFunction, pick: PatternFunction, ply: PatternFunction, pow: PatternFunction,
    range: PatternFunction, range2: PatternFunction, rarely: PatternFunction, repeatCycles: PatternFunction, ribbon: PatternFunction,
    scramble: PatternFunction, seed: PatternFunction, segment: PatternFunction, shuffle: PatternFunction,
    sometimes: PatternFunction, sometimesBy: PatternFunction, struct: PatternFunction, sub: PatternFunction,
    superimpose: PatternFunction, swing: PatternFunction, undegrade: PatternFunction, undegradeBy: PatternFunction,
    when: PatternFunction, within: PatternFunction, zoom: PatternFunction, always: PatternFunction;
  export function getControlName(alias: string): string;
  export function isControlName(name: string): boolean;
  export function tokenizeNote(note: string): [] | [step: string, accidental: string, octave: number | undefined];
  export function noteToMidi(note: string): number;
  export function freqToMidi(frequency: number): number;
  export function note(pattern: Pattern): Pattern;
  export function freq(pattern: Pattern): Pattern;
  export function n(pattern: Pattern): Pattern;
  export function s(pattern: Pattern): Pattern;
  export function sound(pattern: Pattern): Pattern;
  export function arrange(...sections: [number, unknown][]): Pattern;
  export function cat(...patterns: unknown[]): Pattern;
  export function choose(...values: unknown[]): Pattern;
  export function chooseCycles(...values: unknown[]): Pattern;
  export function every(count: unknown, transform: (pattern: Pattern) => Pattern, pattern: unknown): Pattern;
  export function fast(factor: unknown, pattern: unknown): Pattern;
  export function fastcat(...patterns: unknown[]): Pattern;
  export function irand(max: unknown): Pattern;
  export function pure(value: unknown): Pattern;
  export function ref(accessor: () => number): Pattern;
  export function reify(value: unknown): Pattern;
  export function rev(pattern: unknown): Pattern;
  export function seq(...patterns: unknown[]): Pattern;
  export function sequence(...patterns: unknown[]): Pattern;
  export function slow(factor: unknown, pattern: unknown): Pattern;
  export function slowcat(...patterns: unknown[]): Pattern;
  export function timeCat(...sections: [number, unknown][]): Pattern;
  export function stack(...patterns: Pattern[]): Pattern;
}

declare module '@strudel/mini' {
  import type { Pattern } from '@strudel/core';
  export function h(source: string): Pattern;
  export function mini(...sources: string[]): Pattern;
  export function mini2ast(source: string): unknown;
  export function minify(value: unknown): Pattern;
  export function m(source: string, offset: number): Pattern;
}

declare module '@strudel/transpiler' {
  import type { AnyNode } from 'acorn';

  export interface Widget {
    to: number;
    index: number;
    type: string;
    id?: string;
  }

  export function getWidgetID(widget: Widget): string;
  export function registerWidgetType(type: string): void;
  interface Options {
    id?: string;
    emitMiniLocations?: boolean;
    addReturn?: boolean;
    learning?: {
      statement: string;
      method: string;
      omit: ReadonlySet<number>;
      retainedNames: Set<number>;
      awaitGuard?: { settle: string; resume: string };
      checkedMethods?: ReadonlySet<number>;
      markAsync(): void;
      markTidal(): void;
    };
  }
  export function registerTranspilerPlugin(plugin: {
    walk(context: { options: Options }): {
      enter(node: AnyNode): void;
      leave(this: { replace(node: AnyNode): void }, node: AnyNode, parent: AnyNode | null): void;
    } | undefined;
  }): void;
  export function transpiler(source: string, options?: Options): {
    output: string;
    widgets?: Widget[];
    miniLocations?: [number, number][];
  };
}

declare module '@strudel/draw';
declare module '@strudel/dough';
declare module '@strudel/edo';
declare module '@strudel/kabelsalat';
declare module '@strudel/mondo';
declare module '@strudel/soundfonts';
declare module '@strudel/tidal' {
  import type { Pattern } from '@strudel/core';
  export function initTidal(): Promise<void>;
  export function tidal(source: string, offset?: number, scope?: Record<string, unknown>): Pattern;
}
declare module '@strudel/xen';

declare module '@strudel/webaudio' {
  import type { Hap } from '@strudel/core';
  export function getAudioContext(): AudioContext;
  export function loadWorklets(): Promise<void>;
  export function registerWorklet(url: string): void;
  export function getFrequencyFromValue(value: Record<string, unknown>, defaultNote?: number): number;
  export function registerChainEffect(name: string, effect: (context: {
    audioContext: AudioContext;
    fx: Record<string, unknown>;
    value: Record<string, unknown>;
    chainID: number;
    start: number;
    gateEnd: number;
    releaseEnd: number;
  }) => AudioNode | undefined): void;
  export function registerSynthSounds(): void;
  export type SoundHandle = {
    node: AudioNode;
    nodes: Record<string, AudioNode[]>;
    stop: (time: number) => void;
  };
  export type SoundTrigger = (
    time: number,
    value: Record<string, unknown>,
    ended: () => void,
    cyclesPerSecond: number,
  ) => SoundHandle | undefined | Promise<SoundHandle | undefined>;
  export function getSound(name: string): { onTrigger: SoundTrigger } | undefined;
  export function registerSound(name: string, trigger: SoundTrigger, data?: Record<string, unknown>): void;
  export function onTriggerSample(
    time: number, value: Record<string, unknown>, ended: () => void, bank: SampleBank,
  ): Promise<SoundHandle | undefined>;
  export interface AudioOrbit {
    output: GainNode;
    disconnect(): void;
  }
  export function getSuperdoughAudioController(): {
    nodes: Record<number, AudioOrbit>;
    getOrbit(index: number, channels: number[]): AudioOrbit;
  };
  export function resetGlobalEffects(): void;
  export type SampleBank = string[] | Record<string, string[]>;
  export function registerSampleSource(sound: string, bank: SampleBank): void;
  export function getSampleInfo(value: unknown, bank: SampleBank): { url: string };
  export function getSampleBuffer(value: unknown, bank: SampleBank): Promise<{ buffer: AudioBuffer; playbackRate: number }>;
  export function webaudioOutput(
    hap: Hap,
    deadline: number,
    duration: number,
    cyclesPerSecond: number,
    audioTime: number,
  ): Promise<unknown>;
}

declare module '@strudel/tonal' {
  import type { Pattern } from '@strudel/core';
  export function scale(name: unknown, pattern: unknown): Pattern;
  export function transpose(interval: unknown, pattern: unknown): Pattern;
  export const trans: typeof transpose;
  export const scaleTranspose: typeof transpose;
  export const scaleTrans: typeof transpose;
  export const strans: typeof transpose;
  export function rootNotes(octave: unknown, pattern: unknown): Pattern;
  export function voicing(pattern: unknown): Pattern;
  export function voicings(dictionary: unknown, pattern: unknown): Pattern;
}

interface ImportMetaEnv {
  readonly SCOREWEAVE_SOURCE_REVISION: string;
  readonly SCOREWEAVE_SOURCE_ARCHIVE: string;
  readonly SCOREWEAVE_SOURCE_DIRTY: string;
}
