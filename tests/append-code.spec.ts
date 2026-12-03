import { expect, test } from '@playwright/test';
import { appendCode } from '../src/learning-editor/append-code';

test('appended lines go after existing code with one blank line between', () => {
  expect(appendCode('$: s("bd")', '$: s("hh*8")')).toBe('$: s("bd")\n\n$: s("hh*8")');
  expect(appendCode('$: s("bd")\n', '$: s("hh*8")')).toBe('$: s("bd")\n\n$: s("hh*8")');
  expect(appendCode('$: s("bd")\n\n\n', '$: s("hh*8")')).toBe('$: s("bd")\n\n$: s("hh*8")');
});

test('appending to empty code adds just the lines', () => {
  expect(appendCode('', '$: s("bd")')).toBe('$: s("bd")');
  expect(appendCode('  \n', '$: s("bd")')).toBe('$: s("bd")');
});
