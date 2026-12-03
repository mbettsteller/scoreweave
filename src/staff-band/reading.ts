import { queryLearningEvents } from './learning-query';
import { freqToMidi, noteToMidi, tokenizeNote, type Pattern } from '@strudel/core';
import type { WrittenPitch } from '../naming';

const stepsPerCycle = 16;

export const writtenSteps = {
  whole: 16,
  half: 8,
  'dotted-quarter': 6,
  quarter: 4,
  'dotted-eighth': 3,
  eighth: 2,
  sixteenth: 1,
} as const;

export type WrittenValue = keyof typeof writtenSteps;
const writtenValues = Object.keys(writtenSteps) as WrittenValue[];
const pitchClasses = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const namedAccidentals = new Map<string, WrittenPitch['accidental']>([
  ['', undefined], ['#', 'sharp'], ['b', 'flat'], ['##', 'double-sharp'], ['bb', 'double-flat'],
]);

export function readPitch(value: unknown): { midi: number; written?: WrittenPitch } | undefined {
  if (typeof value !== 'object' || value === null) return;
  const { freq, note, n, s } = value as Record<string, unknown>;
  const pitch = note ?? (s === undefined ? n : undefined);
  if (typeof freq !== 'number' && typeof pitch === 'string') {
    const [step, sign = '', octave = 3] = tokenizeNote(pitch);
    if (!step) return;
    const midi = noteToMidi(pitch);
    const accidental = sign.replaceAll('s', '#').replaceAll('f', 'b');
    if (!namedAccidentals.has(accidental)) return { midi };
    const written: WrittenPitch = { step: step.toUpperCase(), octave };
    const mark = namedAccidentals.get(accidental);
    if (mark) written.accidental = mark;
    return { midi, written };
  }
  const midi = typeof freq === 'number' ? freqToMidi(freq) : pitch;
  if (typeof midi !== 'number' || !Number.isFinite(midi)) return;
  const semitone = Math.round(midi);
  if (Math.abs(midi - semitone) > 1e-8) return { midi };
  const [step, sign] = pitchClasses[((semitone % 12) + 12) % 12];
  const written: WrittenPitch = { step, octave: Math.floor(semitone / 12) - 1 };
  if (sign) written.accidental = 'sharp';
  return { midi: semitone, written };
}

interface WrittenItem {
  onset: number;
  duration: WrittenValue;
}

export type StaffBandItem = WrittenItem & ({ kind: 'note'; pitch: WrittenPitch; tieToNext?: true } | { kind: 'rest' });

export type StaffBandMarkReason = 'chord' | 'unpitched' | 'off-grid' | 'crosses-measure' | 'out-of-range';
export type StaffBandMark = { onset: number; reason: StaffBandMarkReason };
type Clef = 'treble' | 'bass';

export interface StaffBandMeasure {
  cycle: number;
  clef: Clef;
  items: StaffBandItem[];
  marks: StaffBandMark[];
}

function writeSpan(from: number, to: number, pitch?: WrittenPitch): StaffBandItem[] {
  const items: StaffBandItem[] = [];
  for (const duration of writtenValues) {
    const length = writtenSteps[duration];
    while (from + length <= to) {
      const onset = from / stepsPerCycle;
      from += length;
      if (!pitch) items.push({ kind: 'rest', onset, duration });
      else if (from < to) items.push({ kind: 'note', onset, duration, pitch, tieToNext: true });
      else items.push({ kind: 'note', onset, duration, pitch });
    }
  }
  return items;
}

function queryMeasure(pattern: Pattern, cycle: number, widgetId?: string) {
  return queryLearningEvents(pattern, cycle, cycle + 1).events
    .flatMap(hap => {
      const { whole } = hap;
      if (!whole || (widgetId !== undefined && !hap.hasTag(widgetId))) return [];
      const hasOnset = hap.hasOnset();
      return [{
        start: whole.begin.sub(cycle).mul(stepsPerCycle),
        end: whole.end.sub(cycle).mul(stepsPerCycle),
        pitch: hasOnset ? readPitch(hap.value) : undefined,
        hasOnset,
      }];
    })
    .sort((left, right) => left.start.compare(right.start));
}

function chooseClef(pitches: number[]): Clef {
  if (!pitches.length) return 'treble';
  pitches.sort((first, second) => first - second);
  const center = (pitches.length - 1) / 2;
  const median = (pitches[Math.floor(center)] + pitches[Math.ceil(center)]) / 2;
  return median >= 60 ? 'treble' : 'bass';
}

function fitsClef(pitch: WrittenPitch, clef: Clef) {
  const position = pitch.octave * 7 + 'CDEFGAB'.indexOf(pitch.step);
  // With three ledger lines, the written pitches run from E3 to F6 or G1 to A4.
  return clef === 'treble' ? position >= 23 && position <= 45 : position >= 11 && position <= 33;
}

function readMeasure(events: ReturnType<typeof queryMeasure>, cycle: number, clef: Clef): StaffBandMeasure {
  const items: StaffBandItem[] = [];
  const marks: StaffBandMark[] = [];
  let latestEnd: (typeof events)[number]['end'] | undefined;
  for (const [index, { start, end, pitch, hasOnset }] of events.entries()) {
    if (hasOnset) {
      items.push(...writeSpan(latestEnd?.ceil().valueOf() ?? 0, start.floor().valueOf()));
      const next = events[index + 1]?.start;
      const overlaps = (latestEnd && start.compare(latestEnd) < 0) || (next && end.compare(next) > 0);
      const onset = start.valueOf() / stepsPerCycle;
      let reason: StaffBandMarkReason | undefined;
      if (overlaps) reason = 'chord';
      else if (end.compare(stepsPerCycle) > 0) reason = 'crosses-measure';
      else if (!pitch) reason = 'unpitched';
      else if (start.d !== 1n || end.d !== 1n) reason = 'off-grid';
      else if (pitch.written && fitsClef(pitch.written, clef)) items.push(...writeSpan(start.valueOf(), end.valueOf(), pitch.written));
      else reason = 'out-of-range';
      if (reason && marks.at(-1)?.onset !== onset) marks.push({ onset, reason });
    }
    if (!latestEnd || end.compare(latestEnd) > 0) latestEnd = end;
  }
  items.push(...writeSpan(latestEnd?.ceil().valueOf() ?? 0, stepsPerCycle));
  return { cycle, clef, items, marks };
}

export function createStaffBandReader(
  pattern: Pattern,
  { measureCount = 2, widgetId }: { measureCount?: number; widgetId?: string } = {},
) {
  const opening = Array.from({ length: measureCount }, (_, cycle) => queryMeasure(pattern, cycle, widgetId));
  const clef = chooseClef(opening.flatMap(events => events.flatMap(({ pitch }) => pitch ? [pitch.midi] : [])));
  return (cycle: number) => readMeasure(opening[cycle] ?? queryMeasure(pattern, cycle, widgetId), cycle, clef);
}
