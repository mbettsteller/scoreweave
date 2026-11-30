declare module '@strudel/core' {
  export interface Hap {
    readonly value: unknown;
    withValue(transform: (value: Record<string, unknown>) => Record<string, unknown>): Hap;
    readonly whole: { begin: { valueOf(): number } };
  }

  export interface Pattern {
    note(): Pattern;
    s(sound: string): Pattern;
    gain(level: number): Pattern;
    queryArc(begin: number, end: number): Hap[];
  }
}

declare module '@strudel/mini' {
  import type { Pattern } from '@strudel/core';
  export function mini(source: string): Pattern;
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
