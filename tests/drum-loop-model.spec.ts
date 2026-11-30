import { expect, test } from '@playwright/test';
import { drumCodeLine, drumSteps, parseDrumCodeLine, type DrumLine } from '../src/drum-loop';

test('Drum Loop code round-trips and expands mixed repeat counts onto the grid', () => {
  const line: DrumLine = {
    on: true,
    slots: [{ sound: '~' }, { sound: 'sd', count: 4 }, { sound: 'bd', count: 2 }, { sound: 'cp' }],
  };
  const { prefix, tokens, suffix } = drumCodeLine(line);
  const code = prefix + tokens.join(' ') + suffix;
  expect(code).toBe('$: s("~ sd*4 bd*2 cp")');
  expect(parseDrumCodeLine(code)).toEqual(line);
  expect(drumSteps([line]).flatMap((hits, step) => hits.map(({ sound }) => [step, sound]))).toEqual([
    [4, 'sd'], [5, 'sd'], [6, 'sd'], [7, 'sd'], [8, 'bd'], [10, 'bd'], [12, 'cp'],
  ]);

  const muted = '_$: s("hh*8 ~*8")';
  const quiet = parseDrumCodeLine(muted);
  expect(quiet).toEqual({ on: false, slots: [{ sound: 'hh', count: 8 }, { sound: '~', count: 8 }] });
  expect(drumSteps([quiet!]).flat()).toEqual([]);
});

test('Drum Loop code accepts just a supported line with counts that fit its slots', () => {
  expect(parseDrumCodeLine('  $: s( "bd*8   hh*8" )  ')).toEqual({
    on: true, slots: [{ sound: 'bd', count: 8 }, { sound: 'hh', count: 8 }],
  });
  for (const code of [
    '$: s("")', '$: s("bd ~ sd")', '$: s("bd ~ sd ~ cp")', '$: s("bd*8 ~ ~ ~")',
    '$: s("bd ~ ~ ~*8")', '$: s("bd*3")', '$: s("bd*1")', '$: s("bowed")',
    '$: s("bd").gain(0.5)', '$: s("bd")\nalert(1)', '$: s("bd"); alert(1)',
  ]) {
    expect(parseDrumCodeLine(code), code).toBeUndefined();
  }
});
