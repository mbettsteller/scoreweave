import type { WrittenPitch } from './naming';

export const demoSecondsPerBeat = 60 / 112;
export const demoPitches = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'] as const;
export type DemoPitch = typeof demoPitches[number];
export const semitonesAboveC: Record<DemoPitch, number> = { C4: 0, D4: 2, E4: 4, F4: 5, G4: 7, A4: 9 };

export function writtenDemoPitch(pitch: DemoPitch): WrittenPitch {
  return { step: pitch[0], octave: Number(pitch.slice(1)) };
}

type Note = {
  pitch: DemoPitch;
  duration: '16' | '8' | '8d' | 'q' | 'h';
  beat: number;
  gate: number;
};

type Rest = { duration: 'qr' };
export type DemoSymbol = Note | Rest;

export const demoMeasures: readonly (readonly DemoSymbol[])[] = [
  [
    { pitch: 'C4', duration: '8d', beat: 0, gate: 0.58 },
    { pitch: 'E4', duration: '16', beat: 0.75, gate: 0.22 },
    { pitch: 'G4', duration: 'q', beat: 1, gate: 0.7 },
    { pitch: 'G4', duration: '8', beat: 2, gate: 0.4 },
    { pitch: 'F4', duration: '8', beat: 2.5, gate: 0.4 },
    { pitch: 'E4', duration: 'q', beat: 3, gate: 0.78 },
  ],
  [
    { pitch: 'D4', duration: 'q', beat: 4, gate: 0.7 },
    { pitch: 'F4', duration: '8', beat: 5, gate: 0.42 },
    { pitch: 'E4', duration: '8', beat: 5.5, gate: 0.42 },
    { pitch: 'D4', duration: 'q', beat: 6, gate: 1 },
    { duration: 'qr' },
  ],
  [
    { pitch: 'C4', duration: '8d', beat: 8, gate: 0.58 },
    { pitch: 'E4', duration: '16', beat: 8.75, gate: 0.22 },
    { pitch: 'G4', duration: 'q', beat: 9, gate: 0.7 },
    { pitch: 'A4', duration: '8', beat: 10, gate: 0.4 },
    { pitch: 'G4', duration: '8', beat: 10.5, gate: 0.4 },
    { pitch: 'F4', duration: 'q', beat: 11, gate: 0.78 },
  ],
  [
    { pitch: 'E4', duration: 'q', beat: 12, gate: 0.7 },
    { pitch: 'D4', duration: 'q', beat: 13, gate: 0.7 },
    { pitch: 'C4', duration: 'h', beat: 14, gate: 1.5 },
  ],
];

export const demoMelody = demoMeasures.flat().filter((symbol): symbol is Note => 'pitch' in symbol);
