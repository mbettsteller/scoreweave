import { expect, test } from '@playwright/test';
import { snapDraggedPitch } from '../src/staff-band/drag-pitch';
import { pitchName } from '../src/naming';

const e4 = { step: 'E', octave: 4 };

test('snaps a vertical drag to the nearest diatonic step', () => {
  expect(snapDraggedPitch(e4, 0, 5)?.token).toBe('e4');
  expect(snapDraggedPitch(e4, -2.4, 5)?.token).toBe('e4');
  expect(snapDraggedPitch(e4, -2.5, 5)?.token).toBe('f4');
  expect(snapDraggedPitch(e4, 2.5, 5)?.token).toBe('d4');
  expect(snapDraggedPitch(e4, -10, 5)?.token).toBe('g4');
});

test('clamps a drag to C4–C5', () => {
  expect(snapDraggedPitch(e4, 100, 5)?.token).toBe('c4');
  expect(snapDraggedPitch(e4, -100, 5)?.token).toBe('c5');
});

test('ignores a drag without valid staff geometry or a diatonic starting pitch', () => {
  expect(snapDraggedPitch(e4, -5, 0)).toBeUndefined();
  expect(snapDraggedPitch(e4, NaN, 5)).toBeUndefined();
  expect(snapDraggedPitch({ step: 'F', octave: 4, accidental: 'sharp' }, -5, 5)).toBeUndefined();
});

test('names a snapped B natural for the learner while keeping its Strudel token', () => {
  const pitch = snapDraggedPitch({ step: 'A', octave: 4 }, -5, 5)!;
  expect(pitchName(pitch, 'de-AT')).toBe('H4');
  expect(pitchName(pitch, 'en-US')).toBe('B4');
  expect(pitch.token).toBe('b4');
});
