import { expect, test } from '@playwright/test';
import { note, s } from '@strudel/core';
import { mini } from '@strudel/mini';
import { queryLearningEvents } from '../src/staff-band/learning-query';

test('queries consecutive slices and stops at the event cap', () => {
  const pattern = s(mini('hh*4096'));
  const arcs: [number, number][] = [];
  const observed = {
    queryArc(from: number, to: number) {
      arcs.push([from, to]);
      return pattern.queryArc(from, to);
    },
  };
  const { events, limited } = queryLearningEvents(observed, 0, 1, { onsetsOnly: true });

  expect(limited).toBe(true);
  expect(events).toHaveLength(1024);
  expect(arcs.length).toBeGreaterThan(1);
  expect(arcs.at(-1)?.[1]).toBeLessThan(1);
  expect(arcs.every(([from, to], index) => to - from < 1 && (index === 0 || arcs[index - 1][1] === from))).toBe(true);
});

test('preserves onsets and counts an initial overlap once', () => {
  const pattern = note(mini('c4 e4 g4'));
  const from = 1 / 8;
  const to = 1;
  const expected = pattern.queryArc(from, to);
  const names = (events: typeof expected) => events.map(event => [event.value, event.whole?.begin.valueOf()]);

  const overlapping = queryLearningEvents(pattern, from, to);
  expect(overlapping.limited).toBe(false);
  expect(names(overlapping.events)).toEqual(names(expected));

  const onsets = queryLearningEvents(pattern, from, to, { onsetsOnly: true });
  expect(names(onsets.events)).toEqual(names(expected.filter(event => event.hasOnset())));
});

test('bounds query work for an enormous playback window even with no events', () => {
  let slices = 0;
  const result = queryLearningEvents({ queryArc: () => { slices++; return []; } }, 0, 1e100);
  expect(result).toEqual({ events: [], limited: true });
  expect(slices).toBeLessThan(600);
});

test('covers a fast playback window past 32 cycles without querying a wide arc', () => {
  const pattern = s(mini('hh'));
  const arcs: [number, number][] = [];
  const observed = {
    queryArc(from: number, to: number) {
      arcs.push([from, to]);
      return pattern.queryArc(from, to);
    },
  };
  const result = queryLearningEvents(observed, 0, 96, { cps: 800, onsetsOnly: true });

  expect(result.limited).toBe(false);
  expect(result.events).toHaveLength(96);
  expect(result.events.at(-1)?.whole?.begin.valueOf()).toBe(95);
  expect(arcs.every(([from, to]) => to - from < 1)).toBe(true);
});

test('continues past the inspection budget in a fast playback tick', () => {
  const pattern = s(mini('hh'));
  const result = queryLearningEvents(pattern, 0, 600, { cps: 5000, onsetsOnly: true, playbackDeadline: Infinity });
  expect(result.limited).toBe(false);
  expect(result.events.at(-1)?.whole?.begin.valueOf()).toBe(599);
});
