import type { NumberField } from './line-vocabulary';

type SliderRange = { min: number; max: number; step: number | 'any' };

// Teaching ranges. Strudel's reference defines orbit/duckorbit as effect bus
// indices, duckattack in seconds, duckdepth as a fraction and transpose in semitones.
const ranges: Record<Exclude<NumberField['role'], 'other'>, SliderRange> = {
  mult: { min: 1, max: 16, step: 1 },
  gain: { min: 0, max: 1, step: 0.05 },
  room: { min: 0, max: 1, step: 0.05 },
  fast: { min: 0.25, max: 4, step: 0.25 },
  orbit: { min: 0, max: 8, step: 1 },
  duckorbit: { min: 0, max: 8, step: 1 },
  duckattack: { min: 0, max: 1, step: 0.01 },
  duckdepth: { min: 0, max: 1, step: 0.05 },
  transpose: { min: -12, max: 12, step: 1 },
};

export function sliderRange({ role, value }: NumberField): SliderRange {
  if (role !== 'other') return ranges[role];
  const limit = Math.min(Number.MAX_VALUE, Math.abs(value) * 2) || 1;
  return value < 0 ? { min: -limit, max: 0, step: 'any' } : { min: 0, max: limit, step: 'any' };
}

export function sliderCode({ signedTrivia }: NumberField, value: string) {
  if (!signedTrivia) return value;
  const { beforeDigits, afterDigits } = signedTrivia;
  const negative = value.startsWith('-');
  const digits = negative ? value.slice(1) : value;
  return `${negative ? '-' : ''}${beforeDigits}${digits}${afterDigits}`;
}
