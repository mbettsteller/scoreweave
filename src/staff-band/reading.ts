import type { Pattern } from '@strudel/core';
import type { WrittenPitch } from '../naming';

interface Quarter {
  onset: number;
  duration: 'quarter';
}

export type StaffBandItem = Quarter & ({ kind: 'note'; pitch: WrittenPitch } | { kind: 'rest' });

export interface StaffBandMeasure {
  cycle: number;
  clef: 'treble' | 'bass';
  items: StaffBandItem[];
}

export function readStaffBandMeasure(pattern: Pattern, cycle: number): StaffBandMeasure | undefined {
  const items = Array.from({ length: 4 }, (_, beat): StaffBandItem => ({
    kind: 'rest', onset: beat / 4, duration: 'quarter',
  }));
  for (const hap of pattern.queryArc(cycle, cycle + 1)) {
    if (!hap.whole || !hap.hasOnset()) return;
    const start = hap.whole.begin.valueOf();
    const onset = start - cycle;
    const beat = onset * 4;
    if (!Number.isInteger(beat) || hap.whole.end.valueOf() - start !== 1 / 4 || items[beat]?.kind !== 'rest') return;

    const value = hap.value;
    if (typeof value !== 'object' || value === null || !('note' in value) || typeof value.note !== 'string') return;
    const pitch = /^([a-g])([4-5])$/.exec(value.note);
    if (!pitch) return;
    items[beat] = {
      kind: 'note',
      onset,
      duration: 'quarter',
      pitch: { step: pitch[1].toUpperCase(), octave: Number(pitch[2]) },
    };
  }
  return { cycle, clef: 'treble', items };
}
