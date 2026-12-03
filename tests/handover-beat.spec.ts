import { expect, test } from '@playwright/test';
import { createHandoverBeat, introBeatDuration } from '../src/intro/handover-beat';

function runningBeat() {
  let audibleTime: number | undefined = 10;
  const endTime = 10 + introBeatDuration;
  const cutoffs = [endTime];
  const events: string[] = [];
  const beat = createHandoverBeat({
    startTime: 10,
    endTime,
    outputTime: () => audibleTime,
    stopAt: time => cutoffs.push(time),
    stop: () => events.push('stopped'),
  }, () => events.push('ended'));

  function advanceOutput(time: number | undefined) {
    audibleTime = time;
    beat.update();
  }

  return { beat, cutoffs, events, advanceOutput };
}

test('schedules expiry exactly eight measures after the Backstage opening', () => {
  const { beat, cutoffs, events, advanceOutput } = runningBeat();
  expect(cutoffs).toHaveLength(1);
  expect(cutoffs[0]).toBeCloseTo(27.142857142857, 10);

  advanceOutput(27.14);
  advanceOutput(undefined);
  expect(events).toEqual([]);

  advanceOutput(27.15);
  advanceOutput(28);
  expect(events).toEqual(['ended']);
  expect(beat.scheduleHandover(28)).toBeUndefined();
});

test('schedules the kit switch on the next measure of the audible Intro beat', () => {
  const { beat, cutoffs, events, advanceOutput } = runningBeat();
  advanceOutput(10.8);

  const switchTime = beat.scheduleHandover(10.9);
  expect(switchTime).toBeCloseTo(12.142857142857, 10);
  expect(cutoffs[1]).toBe(switchTime);
  expect(beat.scheduleHandover(11)).toBeUndefined();

  advanceOutput(12.14);
  expect(events).toEqual([]);
  advanceOutput(switchTime);
  expect(events).toEqual(['ended']);
});

test('skips a measure when the incoming sources need more render lead', () => {
  const { beat, advanceOutput } = runningBeat();
  advanceOutput(12.10);

  expect(beat.scheduleHandover(12.15)).toBeCloseTo(14.285714285714, 10);
});

test('takes a safe boundary exactly at the incoming sources’ earliest start', () => {
  const { beat, advanceOutput } = runningBeat();
  advanceOutput(12.10);

  const earliest = 85 / 7;
  expect(beat.scheduleHandover(earliest)).toBe(earliest);
});

test('advances to the next measure when the output clock is on a downbeat', () => {
  const { beat, advanceOutput } = runningBeat();
  advanceOutput(85 / 7);

  expect(beat.scheduleHandover(85 / 7)).toBeCloseTo(100 / 7, 10);
});

test('allows an incoming start on the expiry measure', () => {
  const { beat, cutoffs, advanceOutput } = runningBeat();
  advanceOutput(27);

  expect(beat.scheduleHandover(27.1)).toBe(cutoffs[0]);
  expect(cutoffs).toHaveLength(1);
  expect(beat.scheduleHandover(27.1)).toBeUndefined();
});

test('keeps the original expiry if no safe boundary remains', () => {
  const { beat, cutoffs, events, advanceOutput } = runningBeat();
  advanceOutput(27.13);

  expect(beat.scheduleHandover(27.2)).toBeUndefined();
  expect(cutoffs).toHaveLength(1);
  advanceOutput(27.15);
  expect(events).toEqual(['ended']);
});

test('uses the render clock to keep the measure grid when an output reading is unavailable', () => {
  const { beat, cutoffs, advanceOutput } = runningBeat();
  advanceOutput(undefined);

  const switchTime = beat.scheduleHandover(12.15);
  expect(switchTime).toBeCloseTo(14.285714285714, 10);
  expect(cutoffs[1]).toBe(switchTime);
});

test('stops immediately and reports the end once', () => {
  const { beat, events, advanceOutput } = runningBeat();
  beat.stop();
  beat.stop();
  advanceOutput(28);

  expect(events).toEqual(['stopped', 'ended']);
});

test('cancels a queued handover without notifying the view being closed', () => {
  const { beat, events, advanceOutput } = runningBeat();
  beat.scheduleHandover(11);
  beat.cancel();
  beat.cancel();
  beat.stop();
  advanceOutput(28);

  expect(events).toEqual(['stopped']);
  expect(beat.scheduleHandover(11)).toBeUndefined();
});
