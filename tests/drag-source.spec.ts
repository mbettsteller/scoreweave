import { expect, test } from '@playwright/test';
import { rewriteDraggedNote } from '../src/staff-band/drag-source';

const source = 'setcpm(112/4)\n$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba").room(0.5)._staff()\n$: s("bd ~ sd ~, hh*8")';
const secondC4 = [48, 50] as const;
const c4 = { step: 'C', octave: 4 };
const b4 = { step: 'B', octave: 4 };

test('rewrites only the picked occurrence of a repeated note token', () => {
  expect(rewriteDraggedNote(source, secondC4, c4, b4)).toBe(
    'setcpm(112/4)\n$: note("<[c4 e4 g4 a4] [g4 f4 d4 b4]>").s("marimba").room(0.5)._staff()\n$: s("bd ~ sd ~, hh*8")',
  );
});

test('preserves the source for an unchanged pitch, stale range or invalid offsets', () => {
  expect(rewriteDraggedNote(source, secondC4, c4, c4)).toBe(source);
  expect(rewriteDraggedNote(source, [45, 47], c4, b4)).toBe(source);
  expect(rewriteDraggedNote(source, [48.5, 50], c4, b4)).toBe(source);
  expect(rewriteDraggedNote('c4', [0, 3], c4, b4)).toBe('c4');
});
