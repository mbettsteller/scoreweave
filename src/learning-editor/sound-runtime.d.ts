declare module '@strudel/webaudio' {
  export const analysers: Record<string, AnalyserNode | undefined>;
  export function registerZZFXSounds(): void;
  export function getADSRValues(values: unknown[]): [number, number, number, number];
  export function getFrequencyFromValue(value: Record<string, unknown>): number;
  export function getParamADSR(
    param: AudioParam, attack: number, decay: number, sustain: number, release: number,
    min: number, max: number, begin: number, end: number, curve?: string,
  ): void;
  export function onceEnded(node: AudioNode, callback: () => void): void;
  export function releaseAudioNode(node: AudioNode): void;
  export function soundAlias(original: string, alias: string): void;
  export function aliasBank(aliases: Record<string, string | string[]>): Promise<void>;
  export function aliasBank(bank: string, aliases: string | string[]): Promise<void>;
  export function registerSampleSource(
    sound: string, bank: SampleBank, data: Record<string, unknown>,
  ): void;
  export function getLoadedBuffer(url: string): AudioBuffer | undefined;
  export function superdough(
    value: Record<string, unknown>, audioTime: number, duration: number, cps: number, cycle: number,
  ): Promise<unknown>;
  export const soundMap: {
    get(): Record<string, { onTrigger: SoundTrigger; data: Record<string, unknown> }>;
  };
}

declare module '@strudel/core' {
  export function getSoundIndex(index: number, numberOfSounds: number): number;
  export function valueToMidi(value: object): number;
  interface Pattern {
    clip(value: number): Pattern;
    release(value: number): Pattern;
    piano(): Pattern;
  }
}
