import type { Hap } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';
import { createOutputClock } from '../output-clock';
import { evaluateLearningCode, type LearningEvaluation } from '../staff-band/strudel';
import { createEditorAudioGroup } from './audio-output';
import { prepareEditorSounds } from './sounds';

const lookAhead = 0.13;
const scheduleEvery = 25;
const renderGuard = 0.006;
const cycleTolerance = 1e-8;
const attackLead = 0.055;
const exampleFade = 0.04;
const duckLevel = 0.25;

type AudioGroup = ReturnType<typeof createEditorAudioGroup>;
type Revision = { time: number; cycle: number; result: LearningEvaluation };
export type EditorOutput = { cycle: number; result: LearningEvaluation; locations: NonNullable<Hap['context']['locations']> };

function cycleAt(revision: Revision, time: number) {
  return revision.cycle + Math.max(0, time - revision.time) * revision.result.cps;
}

function timeAt(revision: Revision, cycle: number) {
  return revision.time + (cycle - revision.cycle) / revision.result.cps;
}

function scheduleEvents(group: AudioGroup, revision: Revision, from: number, to: number) {
  const { result } = revision;
  try {
    const onsets = result.patterns.flatMap(({ pattern }) => pattern
      .queryArc(cycleAt(revision, from), cycleAt(revision, to), { _cps: result.cps })
      .filter(hap => hap.hasOnset()))
      .sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
    for (const hap of onsets) {
      const onset = Number(hap.whole.begin);
      const when = timeAt(revision, onset);
      if (when < from - cycleTolerance || when >= to - cycleTolerance) continue;
      const duration = (Number(hap.whole.end) - onset) / result.cps;
      group.trigger(hap, when, duration, result.cps);
    }
  } catch {
    // A time-varying pattern can fail beyond the initial evaluation window.
  }
}

export function createEditorPlayer(onOutput: (output?: EditorOutput) => void) {
  let generation = 0;
  let previewRequest = 0;
  let latest: LearningEvaluation | undefined;
  let replaceWhilePlaying: ((result: LearningEvaluation) => number) | undefined;
  let dispose: (() => void) | undefined;
  let stopExample: (() => void) | undefined;
  let music: AudioGroup | undefined;
  let output: GainNode | undefined;

  function mix(context: AudioContext) {
    if (!output) {
      output = context.createGain();
      output.connect(context.destination);
    }
    return output;
  }

  function releaseOutput() {
    output?.disconnect();
    output = undefined;
  }

  function stop() {
    generation++;
    const close = dispose;
    dispose = undefined;
    close?.();
    music = undefined;
    stopExample?.();
    stopExample = undefined;
    releaseOutput();
    replaceWhilePlaying = undefined;
    onOutput();
  }

  function replace(result: LearningEvaluation) {
    latest = result;
    return replaceWhilePlaying?.(result);
  }

  async function play() {
    stop();
    const current = generation;
    const context = getAudioContext();
    try {
      await Promise.all([context.resume(), prepareEditorSounds()]);
    } catch (error) {
      if (current === generation) throw error;
      return;
    }
    if (current !== generation || !latest) return;
    const start = context.currentTime + attackLead;
    const revisions: Revision[] = [{ time: start, cycle: 0, result: latest }];
    let scheduledThrough = start;
    let frame = 0;
    const group = createEditorAudioGroup(context, mix(context), 'music');
    music = group;

    function schedule() {
      const now = context.currentTime;
      const horizon = now + lookAhead;
      if (scheduledThrough < now + renderGuard) scheduledThrough = now + renderGuard;
      while (scheduledThrough < horizon) {
        const next = revisions.findIndex(revision => revision.time > scheduledThrough);
        const revision = revisions[next < 0 ? revisions.length - 1 : next - 1];
        const until = Math.min(horizon, revisions[next]?.time ?? Infinity);
        scheduleEvents(group, revision, scheduledThrough, until);
        scheduledThrough = until;
      }
    }

    const readOutputTime = createOutputClock(context);
    function followOutput() {
      const now = readOutputTime();
      if (now !== undefined && now >= start - cycleTolerance) {
        while (revisions[1]?.time <= now) revisions.shift();
        const revision = revisions[0];
        const cycle = cycleAt(revision, now);
        let locations: EditorOutput['locations'] = [];
        try {
          locations = revision.result.patterns.flatMap(({ pattern }) => pattern
            .queryArc(cycle, cycle + 0.00001, { _cps: revision.result.cps })
            .flatMap(event => event.whole && Number(event.whole.begin) <= cycle + cycleTolerance
              ? event.context.locations ?? [] : []));
        } catch {
          // Keep the output clock running if a later cycle cannot be queried.
        }
        onOutput({ cycle, result: revision.result, locations });
      }
      frame = requestAnimationFrame(followOutput);
    }

    replaceWhilePlaying = result => {
      const last = revisions.at(-1)!;
      if (scheduledThrough <= last.time) {
        last.result = result;
        return last.cycle;
      }
      const boundary = Math.max(scheduledThrough, context.currentTime + renderGuard);
      const cycle = Math.ceil(cycleAt(last, boundary) - cycleTolerance);
      revisions.push({ cycle, time: timeAt(last, cycle), result });
      return cycle;
    };

    const timer = window.setInterval(schedule, scheduleEvery);
    dispose = () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
      group.stop();
    };
    schedule();
    frame = requestAnimationFrame(followOutput);
  }

  async function preview(source: string) {
    const result = evaluateLearningCode(source);
    if (!result.ok || !result.patterns.length) return;
    const current = generation;
    const request = ++previewRequest;
    const context = getAudioContext();
    await Promise.all([context.resume(), prepareEditorSounds()]);
    if (current !== generation || request !== previewRequest) return;

    stopExample?.();
    const group = createEditorAudioGroup(context, mix(context), 'example');
    const start = context.currentTime + attackLead;
    const end = start + Math.min(2 / result.cps, 5);
    const revision = { time: start, cycle: 0, result };
    let scheduledThrough = start;

    group.gain.setValueAtTime(1, end - exampleFade);
    group.gain.linearRampToValueAtTime(0, end);
    if (music) {
      const gain = music.gain;
      const now = context.currentTime;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.setValueAtTime(level, start);
      gain.linearRampToValueAtTime(duckLevel, start + exampleFade);
      gain.setValueAtTime(duckLevel, end);
      gain.linearRampToValueAtTime(1, end + exampleFade);
    }

    function tick() {
      const now = context.currentTime;
      if (now >= end) {
        close();
        stopExample = undefined;
        if (!music) releaseOutput();
        return;
      }
      const from = Math.max(scheduledThrough, now + renderGuard);
      const to = Math.min(end, now + lookAhead);
      if (from >= to) return;
      scheduleEvents(group, revision, from, to);
      scheduledThrough = to;
    }

    const timer = window.setInterval(tick, scheduleEvery);
    function close() {
      window.clearInterval(timer);
      group.stop();
    }
    stopExample = close;
    tick();
  }

  return { play, preview, replace, stop };
}
