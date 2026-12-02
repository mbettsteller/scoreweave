import type { Hap } from '@strudel/core';
import { getAudioContext, getSuperdoughAudioController, resetGlobalEffects, webaudioOutput } from '@strudel/webaudio';
import { createOutputClock } from '../output-clock';
import type { LearningEvaluation } from '../staff-band/strudel';
import { canPlayEditorSound, prepareEditorSounds } from './sounds';

const lookAhead = 0.13;
const scheduleEvery = 25;
const renderGuard = 0.006;
const cycleTolerance = 1e-8;
const editorOrbit = 64;
const orbitCount = 16;

type Revision = { time: number; cycle: number; result: LearningEvaluation };
export type EditorOutput = { cycle: number; result: LearningEvaluation; locations: NonNullable<Hap['context']['locations']> };

function cycleAt(revision: Revision, time: number) {
  return revision.cycle + Math.max(0, time - revision.time) * revision.result.cps;
}

function timeAt(revision: Revision, cycle: number) {
  return revision.time + (cycle - revision.cycle) / revision.result.cps;
}

function orbitNumber(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < orbitCount ? value : 0;
}

export function createEditorPlayer(onOutput: (output?: EditorOutput) => void) {
  let generation = 0;
  let latest: LearningEvaluation | undefined;
  let replaceWhilePlaying: ((result: LearningEvaluation) => number) | undefined;
  let dispose: (() => void) | undefined;

  function stop() {
    generation++;
    const close = dispose;
    dispose = undefined;
    close?.();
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
      await Promise.all([context.resume(), prepareEditorSounds(context)]);
    } catch (error) {
      if (current === generation) throw error;
      return;
    }
    if (current !== generation || !latest) return;
    const start = context.currentTime + 0.055;
    const revisions: Revision[] = [{ time: start, cycle: 0, result: latest }];
    let scheduledThrough = start;
    let frame = 0;
    const output = context.createGain();
    output.connect(context.destination);
    const orbits = new Set<number>();

    function onsets(revision: Revision, from: number, to: number) {
      return revision.result.patterns.flatMap(({ pattern }) => pattern
        .queryArc(from, to, { _cps: revision.result.cps })
        .filter(hap => hap.hasOnset()))
        .sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
    }

    function connectOrbit(index: number) {
      if (orbits.has(index)) return;
      const orbit = getSuperdoughAudioController().getOrbit(index, [0, 1]);
      orbit.output.disconnect();
      orbit.output.connect(output);
      orbits.add(index);
    }

    function trigger(revision: Revision, hap: Hap, when: number, duration: number) {
      if (typeof hap.value !== 'object' || hap.value === null) return;
      const value = hap.value as Record<string, unknown>;
      const sound = typeof value.s === 'string' ? value.s : 'triangle';
      if (!canPlayEditorSound(typeof value.bank === 'string' ? `${value.bank}_${sound}` : sound)) return;
      const orbit = editorOrbit + orbitNumber(value.orbit);
      const duckorbit = value.duckorbit === undefined ? undefined
        : [value.duckorbit].flat().map(index => editorOrbit + orbitNumber(index));
      connectOrbit(orbit);
      duckorbit?.forEach(connectOrbit);
      const event = hap.withValue(value => ({
        ...value, s: sound, orbit, duckorbit, source: undefined, bus: undefined, workletSrc: undefined, FX: [],
      }));
      void webaudioOutput(event, when - context.currentTime, duration, revision.result.cps, when).catch(() => {
        // A single event with incompatible audio controls leaves the other lines playing.
      });
    }

    function schedule() {
      const now = context.currentTime;
      const horizon = now + lookAhead;
      if (scheduledThrough < now + renderGuard) scheduledThrough = now + renderGuard;
      while (scheduledThrough < horizon) {
        const next = revisions.findIndex(revision => revision.time > scheduledThrough);
        const revision = revisions[next < 0 ? revisions.length - 1 : next - 1];
        const until = Math.min(horizon, revisions[next]?.time ?? Infinity);
        const from = cycleAt(revision, scheduledThrough);
        const to = cycleAt(revision, until);
        try {
          for (const hap of onsets(revision, from, to)) {
            const onset = Number(hap.whole.begin);
            const when = timeAt(revision, onset);
            if (when < scheduledThrough - cycleTolerance || when >= until - cycleTolerance) continue;
            const duration = (Number(hap.whole.end) - onset) / revision.result.cps;
            trigger(revision, hap, when, duration);
          }
        } catch {
          // A time-varying pattern can fail beyond the initial evaluation window.
        }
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
      output.disconnect();
      resetGlobalEffects();
    };
    schedule();
    frame = requestAnimationFrame(followOutput);
  }

  return { play, replace, stop };
}
