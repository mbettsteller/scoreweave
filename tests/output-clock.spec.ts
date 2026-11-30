import { expect, test } from '@playwright/test';
import { createOutputClock } from '../src/output-clock';
import { gotoPitchLesson } from './navigation';

const running = { state: 'running' as const, currentTime: 2, baseLatency: 0.02, outputLatency: 0.08 };

type HighlightFrame = {
  elapsed: number;
  rejected: boolean;
  code: string | null;
  staff: string | null;
  piano: string | null;
};

declare global {
  interface Window {
    outputClockFrames: HighlightFrame[];
  }
}

test('one rejected timestamp near the phrase end preserves all three highlights', async ({ page }) => {
  await page.addInitScript(() => {
    const injectRejection = location.search === '?reject-timestamp';
    window.outputClockFrames = [];
    const simulatedLag = 0.5;
    let start: number | undefined;
    let injected = false;

    for (const key of ['baseLatency', 'outputLatency']) {
      Object.defineProperty(AudioContext.prototype, key, { get: () => undefined });
    }
    AudioContext.prototype.getOutputTimestamp = function () {
      const renderTime = this.currentTime;
      start ??= renderTime;
      const elapsed = renderTime - start;
      // At 120 BPM the phrase occupies four seconds plus the scheduled lead-in.
      // Inject after render time has passed that end, while simulated output is still on C5.
      const rejected = injectRejection && !injected && elapsed >= 4.13;
      injected ||= rejected;
      queueMicrotask(() => window.outputClockFrames.push({
        elapsed,
        rejected,
        code: document.querySelector('#pattern mark')?.textContent ?? null,
        staff: document.querySelector('.staff-note[aria-pressed=true]')?.getAttribute('aria-label') ?? null,
        piano: document.querySelector('.piano-key[aria-pressed=true]')?.getAttribute('aria-label') ?? null,
      }));
      return rejected ? { contextTime: 0, performanceTime: 0 } : {
        contextTime: Math.max(0, renderTime - simulatedLag),
        performanceTime: performance.now(),
      };
    };
  });

  const traces: HighlightFrame[][] = [];
  for (const path of ['/', '/?reject-timestamp']) {
    await gotoPitchLesson(page, path);
    await page.getByRole('combobox', { name: 'Tempo' }).selectOption('120');
    await page.getByRole('button', { name: 'Play phrase' }).click();
    await page.waitForFunction(() => {
      const frame = window.outputClockFrames.at(-1);
      return frame && frame.elapsed > 4.1 && frame.code === null;
    });
    traces.push(await page.evaluate(() => window.outputClockFrames));
  }

  const [steady, interrupted] = traces;
  const rejected = interrupted.findIndex(frame => frame.rejected);
  expect(rejected).toBeGreaterThan(0);
  const c5 = { code: 'c5', staff: 'C5 on the staff', piano: 'C5 on the piano' };
  expect(interrupted[rejected - 1]).toMatchObject(c5);
  expect(interrupted[rejected]).toMatchObject(c5);
  expect(interrupted[rejected + 1]).toMatchObject({ ...c5, rejected: false });
  for (const trace of traces) {
    expect(trace.at(-1)).toMatchObject({ code: null, staff: null, piano: null });
  }
  expect(Math.abs(interrupted.at(-1)!.elapsed - steady.at(-1)!.elapsed)).toBeLessThan(0.075);
});

test('projects fresh output timestamps while allowing output to lag rendering', () => {
  const readAt = (contextTime: number, performanceTime: number) =>
    createOutputClock({ ...running, getOutputTimestamp: () => ({ contextTime, performanceTime }) }, () => 1000)();

  expect(readAt(1.4, 900)).toBeCloseTo(1.5, 10);
  expect(readAt(1.5, 1005)).toBeCloseTo(1.495, 10);
  expect(readAt(1.995, 990)).toBe(2);
  expect(readAt(0, 1005)).toBe(0);
});

test('uses the latency estimate when timestamps are missing or implausible', () => {
  expect(createOutputClock(running, () => 1000)()).toBeCloseTo(1.9, 10);
  const stamps = [
    { contextTime: 1 },
    { performanceTime: 995 },
    { contextTime: 0, performanceTime: 0 },
    { contextTime: -1, performanceTime: 995 },
    { contextTime: NaN, performanceTime: 995 },
    { contextTime: 1, performanceTime: Infinity },
    { contextTime: 1.5, performanceTime: 1006 },
    { contextTime: 1.5, performanceTime: 899 },
    { contextTime: 2.008, performanceTime: 1005 },
    { contextTime: 2, performanceTime: 990 },
  ];
  for (const stamp of stamps) {
    const read = createOutputClock({ ...running, getOutputTimestamp: () => stamp }, () => 1000);
    expect(read(), JSON.stringify(stamp)).toBeCloseTo(1.9, 10);
  }
});

test('limits the held projection to the original timestamp age window', () => {
  let now = 1000;
  let stamp = { contextTime: 1.4, performanceTime: 925 };
  const context = { ...running, getOutputTimestamp: () => stamp };
  const read = createOutputClock(context, () => now);
  expect(read()).toBeCloseTo(1.475, 10);

  stamp = { contextTime: 0, performanceTime: 0 };
  now = 1025;
  expect(read()).toBeCloseTo(1.5, 10);

  now = 1026;
  context.currentTime = 2.1;
  context.outputLatency = 0.18;
  expect(read()).toBeCloseTo(1.9, 10);
});

test('takes a healthy timestamp over the held mapping and clears the hold on suspension', () => {
  let now = 1000;
  let stamp = { contextTime: 1.4, performanceTime: 1000 };
  const context = {
    ...running,
    state: 'running' as AudioContextState,
    getOutputTimestamp: () => stamp,
  };
  const read = createOutputClock(context, () => now);
  expect(read()).toBe(1.4);

  now = 1010;
  stamp = { contextTime: 1.5, performanceTime: 1010 };
  expect(read()).toBe(1.5);
  now = 1020;
  stamp = { contextTime: 0, performanceTime: 0 };
  expect(read()).toBeCloseTo(1.51, 10);

  const replay = createOutputClock(context, () => now);
  expect(replay()).toBeCloseTo(1.9, 10);

  context.state = 'suspended';
  expect(read()).toBeUndefined();
  context.state = 'running';
  expect(read()).toBeCloseTo(1.9, 10);
});

test('uses only finite nonnegative latencies and starts no earlier than zero', () => {
  expect(createOutputClock({ state: 'running', currentTime: 2 })()).toBe(2);
  expect(createOutputClock({ ...running, baseLatency: Infinity })()).toBeCloseTo(1.92, 10);
  expect(createOutputClock({ ...running, outputLatency: -1 })()).toBeCloseTo(1.98, 10);
  expect(createOutputClock({ ...running, currentTime: 0.01 })()).toBe(0);
  expect(createOutputClock({ ...running, currentTime: NaN })()).toBeUndefined();
});

test('holds its position across clock changes and suspension until output catches up', () => {
  let now = 1000;
  let stamp = { contextTime: 0, performanceTime: 0 };
  const context = {
    ...running,
    state: 'running' as AudioContextState,
    currentTime: 1,
    getOutputTimestamp: () => stamp,
  };
  const read = createOutputClock(context, () => now);
  expect(read()).toBeCloseTo(0.9, 10);

  stamp = { contextTime: 0.897, performanceTime: 1000 };
  expect(read()).toBeCloseTo(0.9, 10);
  now = 1010;
  stamp = { contextTime: 0.906, performanceTime: 1010 };
  expect(read()).toBeCloseTo(0.906, 10);
  context.currentTime = 1.003;
  stamp = { contextTime: 0, performanceTime: 0 };
  expect(read()).toBeCloseTo(0.906, 10);

  context.state = 'suspended';
  expect(read()).toBeUndefined();
  context.state = 'running';
  expect(read()).toBeCloseTo(0.906, 10);
  const replay = createOutputClock(context, () => now);
  expect(replay()).toBeCloseTo(0.903, 10);
  context.currentTime = 1.03;
  expect(read()).toBeCloseTo(0.93, 10);
});
