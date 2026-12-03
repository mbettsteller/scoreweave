import type { Hap } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';
import { createOutputClock } from '../output-clock';
import { queryLearningEvents } from '../staff-band/learning-query';
import { evaluateLearningCode, type LearningEvaluation, type LearningLine } from '../staff-band/strudel';
import { createEditorAudioGroup, type EditorSoundStatus } from './audio-output';
import { prepareEditorSounds } from './sounds';
import { createVisualAnalysis } from './visual-analysis';
import { highlightedLocations, type HighlightedLocation } from './visual-sources';

const lookAhead = 0.13;
const scheduleEvery = 25;
const renderGuard = 0.006;
const cycleTolerance = 1e-8;
const attackLead = 0.055;
const exampleFade = 0.04;
const duckLevel = 0.25;

type AudioGroup = ReturnType<typeof createEditorAudioGroup>;
type Revision = { time: number; cycle: number; result: LearningEvaluation; audition?: LearningEvaluation };
type SuggestionPreview = { result: LearningEvaluation; finished: () => void };
export type ContinuedPlayback = {
  /** The audible handover boundary and render cutoff on the player's audio timeline. */
  startTime: number;
  endTime: number;
  outputTime: () => number | undefined;
  stopAt: (time: number) => void;
  stop: () => void;
};
type TimedPlayback = {
  fromCycle: number;
  endCycle: number;
  continueForSeconds: number;
  fade?: { fromCycle: number; includes: (line: LearningLine) => boolean };
  onRenderEnd?: () => void;
  finished: (playback?: ContinuedPlayback) => void;
};
export type EditorOutput = { cycle: number; result: LearningEvaluation; locations: HighlightedLocation[] };

function cycleAt(revision: Revision, time: number) {
  return revision.cycle + Math.max(0, time - revision.time) * revision.result.cps;
}

function timeAt(revision: Revision, cycle: number) {
  return revision.time + (cycle - revision.cycle) / revision.result.cps;
}

function scheduleEvents(
  output: (line: LearningLine, time: number) => AudioGroup | undefined,
  revision: Revision, from: number, to: number, canStartLate: () => boolean,
) {
  const result = revision.audition ?? revision.result;
  // The pinned website biases filter envelopes for programs marked @version 1.0.
  const filterAnchor = result.metadata?.version === '1.0' ? 0.5 : undefined;
  try {
    const start = cycleAt(revision, from);
    const end = cycleAt(revision, to);
    const playbackDeadline = performance.now() + scheduleEvery / 2;
    const onsets = result.patterns.flatMap(line => queryLearningEvents(line.pattern, start, end, {
      cps: result.cps, onsetsOnly: true, playbackDeadline,
    }).events
      .filter(hap => hap.hasOnset())
      .map(hap => ({ hap, line })))
      .sort((a, b) => Number(a.hap.whole.begin) - Number(b.hap.whole.begin));
    for (const { hap, line } of onsets) {
      const onset = Number(hap.whole.begin);
      const when = timeAt(revision, onset);
      if (when < from - cycleTolerance || when >= to - cycleTolerance) continue;
      const duration = (Number(hap.whole.end) - onset) / result.cps;
      output(line, when)?.trigger(hap, when, duration, result.cps, line.line, canStartLate, filterAnchor);
    }
  } catch {
    // A time-varying pattern can fail beyond the initial evaluation window.
  }
}

export function createEditorPlayer(
  onOutput: (output?: EditorOutput) => void,
  options: { teaching?: boolean; soundStatus?: EditorSoundStatus } = {},
) {
  let generation = 0;
  let previewRequest = 0;
  let latest: LearningEvaluation | undefined;
  let replaceWhilePlaying: ((result: LearningEvaluation, audition?: LearningEvaluation) => number) | undefined;
  let rescheduleWhilePlaying: ((endCycle: number, fadeFromCycle?: number) => void) | undefined;
  let dispose: (() => void) | undefined;
  let stopExample: (() => void) | undefined;
  let stopFeedback: (() => void) | undefined;
  let music: AudioGroup | undefined;
  let output: GainNode | undefined;
  let readCycle: (() => number) | undefined;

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

  function releaseIdleOutput() {
    if (!music && !stopExample && !stopFeedback) releaseOutput();
  }

  function stop() {
    generation++;
    const close = dispose;
    dispose = undefined;
    close?.();
    music = undefined;
    stopExample?.();
    stopExample = undefined;
    stopFeedback?.();
    releaseOutput();
    replaceWhilePlaying = undefined;
    rescheduleWhilePlaying = undefined;
    readCycle = undefined;
    onOutput();
  }

  function replace(result: LearningEvaluation) {
    latest = result;
    return replaceWhilePlaying?.(result);
  }

  async function startPlayback(initial?: SuggestionPreview, timed?: TimedPlayback) {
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
    const opening = { time: start, cycle: timed?.fromCycle ?? 0, result: latest, audition: initial?.result };
    const revisions: Revision[] = [opening];
    let handoverTime = Infinity;
    let end = initial ? start + 2 / latest.cps : Infinity;
    let handedOver = false;
    let scheduledThrough = start;
    let frame = 0;
    const group = createEditorAudioGroup(context, mix(context), 'music', options);
    music = group;
    const fade = timed?.fade;
    const fadingGroup = fade && createEditorAudioGroup(context, mix(context), 'music', options);
    const route = (line: LearningLine, time: number) => {
      if (!fade || !fadingGroup || !fade.includes(line)) return group;
      if (time < handoverTime) return fadingGroup;
    };
    if (timed) {
      rescheduleWhilePlaying = (endCycle, fadeFromCycle) => {
        handoverTime = timeAt(opening, endCycle);
        end = handoverTime + timed.continueForSeconds;
        const now = context.currentTime;
        group.gain.cancelScheduledValues(now);
        group.gain.setValueAtTime(0, end);
        if (fadingGroup && fadeFromCycle !== undefined) {
          fadingGroup.gain.cancelScheduledValues(now);
          fadingGroup.gain.setValueAtTime(1, timeAt(opening, fadeFromCycle));
          fadingGroup.gain.linearRampToValueAtTime(0, handoverTime);
        }
      };
      rescheduleWhilePlaying(timed.endCycle, fade?.fromCycle);
    }

    function stopPlayback() {
      if (current === generation) stop();
    }

    function stopAt(time: number) {
      if (current !== generation || time >= end) return;
      end = time;
      group.gain.setValueAtTime(0, end);
    }

    function revisionIndexAt(time: number) {
      const next = revisions.findIndex(revision => revision.time > time);
      return next === -1 ? revisions.length - 1 : Math.max(0, next - 1);
    }

    function schedule() {
      const now = context.currentTime;
      if (timed && now >= end) {
        if (handedOver) stopPlayback();
        else {
          releaseMusic();
          // The output follower can still complete the view handover when its clock advances.
          timed.onRenderEnd?.();
        }
        return;
      }
      const horizon = Math.min(now + lookAhead, end);
      if (scheduledThrough < now + renderGuard) scheduledThrough = now + renderGuard;
      while (scheduledThrough < horizon) {
        const index = revisionIndexAt(scheduledThrough);
        const revision = revisions[index];
        const until = Math.min(horizon, revisions[index + 1]?.time ?? Infinity);
        scheduleEvents(route, revision, scheduledThrough, until, () => {
          const time = context.currentTime;
          return time < end && revisions[revisionIndexAt(time)] === revision
            && (!fade || time < handoverTime);
        });
        scheduledThrough = until;
      }
    }

    const readOutputTime = createOutputClock(context);
    const visualAnalysis = createVisualAnalysis(context);
    readCycle = () => {
      const now = readOutputTime();
      if (now === undefined) return opening.cycle;
      let revision = revisions[0];
      for (const candidate of revisions) {
        if (candidate.time > now) break;
        revision = candidate;
      }
      return cycleAt(revision, now);
    };
    function followOutput() {
      const renderTime = context.currentTime;
      if (renderTime >= start) {
        const { result, audition } = revisions[revisionIndexAt(renderTime)];
        visualAnalysis.sample((audition ?? result).visuals, renderTime);
      }
      const now = readOutputTime();
      if (timed && now !== undefined && now >= handoverTime) {
        if (now >= end) {
          stopPlayback();
          timed.finished();
        } else {
          handedOver = true;
          timed.finished({ startTime: handoverTime, endTime: end, outputTime: readOutputTime, stopAt, stop: stopPlayback });
          if (context.currentTime >= end) stopPlayback();
        }
        return;
      }
      if (initial && now !== undefined && now >= end) {
        stop();
        initial.finished();
        return;
      }
      if (now !== undefined && now >= start - cycleTolerance) {
        while (revisions[1]?.time <= now) revisions.shift();
        const revision = revisions[0];
        const cycle = cycleAt(revision, now);
        visualAnalysis.publish(revision.result.visuals, now);
        let locations: EditorOutput['locations'] = [];
        try {
          locations = revision.result.patterns.flatMap(({ pattern }) =>
            queryLearningEvents(pattern, cycle, cycle + 0.00001, { cps: revision.result.cps }).events
            .flatMap(event => event.whole && Number(event.whole.begin) <= cycle + cycleTolerance
              ? highlightedLocations(event) : []));
        } catch {
          // Keep the output clock running if a later cycle cannot be queried.
        }
        onOutput({ cycle, result: revision.result, locations });
      }
      if (current === generation) frame = requestAnimationFrame(followOutput);
    }

    replaceWhilePlaying = (result, audition) => {
      const boundary = Math.max(scheduledThrough, context.currentTime + renderGuard);
      const anchor = revisions[revisionIndexAt(boundary)];
      const cycle = Math.ceil(cycleAt(anchor, boundary) - cycleTolerance);
      const time = timeAt(anchor, cycle);
      const pending = revisions.findIndex(revision => revision.time >= time);
      if (pending !== -1) revisions.length = pending;
      revisions.push({ cycle, time, result, audition });
      if (audition) {
        const resume = time + 2 / result.cps;
        revisions.push({ cycle: cycle + 2, time: resume, result });
        if (initial) end = resume;
      }
      return cycle;
    };

    const timer = window.setInterval(schedule, scheduleEvery);
    function releaseMusic() {
      window.clearInterval(timer);
      group.stop();
      fadingGroup?.stop();
    }
    dispose = () => {
      releaseMusic();
      cancelAnimationFrame(frame);
    };
    schedule();
    frame = requestAnimationFrame(followOutput);
    return start;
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
    const group = createEditorAudioGroup(context, mix(context), 'example', options);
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
        releaseIdleOutput();
        return;
      }
      const from = Math.max(scheduledThrough, now + renderGuard);
      const to = Math.min(end, now + lookAhead);
      if (from >= to) return;
      scheduleEvents(() => group, revision, from, to, () => context.currentTime < end);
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

  async function enableMissionFeedback() {
    const context = getAudioContext();
    if (context.state !== 'running') await context.resume();
  }

  async function playMissionSuccess() {
    const current = generation;
    await enableMissionFeedback();
    if (current !== generation) return;
    stopFeedback?.();
    const context = getAudioContext();
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.connect(envelope).connect(mix(context));
    const start = context.currentTime;
    tone.frequency.setValueAtTime(523.25, start);
    tone.frequency.setValueAtTime(783.99, start + 0.06);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.09, start + 0.015);
    envelope.gain.linearRampToValueAtTime(0, start + 0.18);
    const close = () => {
      tone.onended = null;
      tone.disconnect();
      envelope.disconnect();
      stopFeedback = undefined;
      releaseIdleOutput();
    };
    tone.onended = stopFeedback = close;
    tone.start(start);
    tone.stop(start + 0.18);
  }

  async function previewSuggestion(result: LearningEvaluation, finished: () => void) {
    if (!latest) return;
    if (replaceWhilePlaying) replaceWhilePlaying(latest, result);
    else await startPlayback({ result, finished });
  }

  return {
    play: (timed?: TimedPlayback) => startPlayback(undefined, timed),
    rescheduleEnding: (endCycle: number, fadeFromCycle: number) => rescheduleWhilePlaying?.(endCycle, fadeFromCycle),
    preview, previewSuggestion, replace, stop, enableMissionFeedback, playMissionSuccess,
    getTime: () => readCycle?.() ?? 0,
  };
}
