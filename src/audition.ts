import { mini } from '@strudel/mini';
import type { Hap } from '@strudel/core';
import {
  getAudioContext, getSampleBuffer, getSampleInfo, getSuperdoughAudioController, registerSampleSource,
  resetGlobalEffects, webaudioOutput,
} from '@strudel/webaudio';
import c4 from '../tools/demo-audio/piano-c4.wav?url';
import ds4 from './assets/piano-ds4.wav?url';
import fs4 from './assets/piano-fs4.wav?url';
import a4 from './assets/piano-a4.wav?url';
import c5 from './assets/piano-c5.wav?url';
import { createOutputClock } from './output-clock';
import { beatsPerMeasure, changeTempo, measures, miniSource, phrase, secondsPerBeat } from './phrase';
import { rhythmMeasure, type RhythmMeasure } from './rhythm';

const sound = 'piano';
const gain = 1;
const piano = { C4: [c4], 'D#4': [ds4], 'F#4': [fs4], A4: [a4], C5: [c5] };
// Keep the successor editable while leaving time to schedule its attack.
const renderLookahead = 0.1;
const renderGuard = 0.01;
const minimumLead = 0.003;
const recoveryLead = 0.02;
export const patternSuffix = `").s("${sound}").gain(${gain})`;
registerSampleSource(sound, piano);

const events = mini(miniSource).note().s(sound).gain(gain).queryArc(0, measures.length)
  .sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
const cps = 1 / (beatsPerMeasure * secondsPerBeat);
const rhythmSource = (measure: RhythmMeasure) => measure.map(pitch => pitch?.token ?? '~').join(' ');

export function rhythmPattern(measure: RhythmMeasure = rhythmMeasure) {
  return `note("${rhythmSource(measure)}${patternSuffix}`;
}

let sampleRetry = 0;
let generation = 0;
let sounding = false;
let frame = 0;
let wakeScheduler: (() => void) | undefined;
let bpm = 60;
let updateTempo: (() => void) | undefined;

export function setTempo(value: number) {
  bpm = value;
  updateTempo?.();
}

export function stopSound() {
  generation++;
  wakeScheduler?.();
  wakeScheduler = undefined;
  updateTempo = undefined;
  cancelAnimationFrame(frame);
  if (sounding) resetGlobalEffects();
  sounding = false;
}

async function loadPianoSample(note: Hap) {
  const { url } = getSampleInfo(note.value, piano);
  try {
    await getSampleBuffer(note.value, piano);
  } catch (error) {
    const sample = Object.values(piano).find(([current]) => current === url);
    if (sample) {
      // SuperDough 1.3.0 retains failed loads by URL. Replace the failed key once,
      // even if several notes were waiting for the same sample.
      const retry = new URL(url, document.baseURI);
      retry.searchParams.set('retry', String(++sampleRetry));
      sample[0] = retry.href;
    }
    throw error;
  }
}

async function startOutput(notes: readonly Hap[]) {
  stopSound();
  const current = generation;
  const context = getAudioContext();
  try {
    // Resume in the user gesture, but set the attack time after decoding every needed sample.
    await Promise.all([
      context.state === 'running' ? undefined : context.resume(),
      ...notes.map(loadPianoSample),
    ]);
  } catch (error) {
    if (current === generation) throw error;
    return;
  }
  if (current !== generation) return;
  sounding = true;
  return { context, current, start: context.currentTime + 0.06 };
}

export async function auditionPitch(index: number) {
  const event = events[index].withValue(value => ({ ...value, clip: 1 }));
  const output = await startOutput([event]);
  if (!output) return;
  try {
    await webaudioOutput(event, 0.06, 0.45, cps, output.start);
  } catch (error) {
    if (output.current === generation) throw error;
  }
}

interface PlaybackBeat {
  start: number;
  end: number;
  event?: Hap;
}

export function playPhrase(highlight: (index: number) => void) {
  const timeline = phrase.map(({ start, end }, index) => ({ start, end, event: events[index] }));
  return playTimeline(timeline, highlight, true);
}

export async function playRhythmMeasure(
  highlight: (index: number) => void,
  measure: RhythmMeasure = rhythmMeasure,
  onComplete?: () => void,
) {
  const rhythmEvents = mini(rhythmSource(measure)).note().s(sound).gain(gain).queryArc(0, 1);
  const timeline = measure.map((pitch, beat) => {
    const event = pitch && rhythmEvents.find(hap => Number(hap.whole.begin) * beatsPerMeasure === beat);
    if (pitch && !event) throw new Error(`Missing audio event for rhythm beat ${beat + 1}`);
    return { event, start: beat * secondsPerBeat, end: (beat + 1) * secondsPerBeat };
  });
  return playTimeline(timeline, highlight, false, onComplete);
}

async function playTimeline(
  beats: PlaybackBeat[],
  highlight: (index: number) => void,
  adjustableTempo: boolean,
  onComplete?: () => void,
) {
  const output = await startOutput(beats.flatMap(({ event }) => event ? [event] : []));
  if (!output) return;
  const { context, current, start } = output;
  const readOutputTime = createOutputClock(context);
  let timeline = adjustableTempo ? changeTempo(beats, 0, bpm) : beats;
  let queued = -1;
  let gate: AudioParam;
  let tempoPending = false;
  function setRelease(index: number, cancelAt: number) {
    const end = start + timeline[index].end;
    // Start the fixed-tempo fade inside the note so a following rest is silent.
    const fadeStart = adjustableTempo ? end : end - 0.01;
    gate.cancelScheduledValues(cancelAt);
    gate.setValueAtTime(1, fadeStart);
    gate.linearRampToValueAtTime(0, fadeStart + 0.01);
  }

  function recoverOverdueSuffix(index: number, renderTime: number) {
    const first = timeline[index];
    if (!first) return;
    const onset = start + first.start;
    if (onset >= renderTime + minimumLead) return;
    const shift = renderTime + recoveryLead - onset;
    timeline = timeline.map((note, position) => position < index ? note : {
      ...note, start: note.start + shift, end: note.end + shift,
    });
  }

  function retime(audibleTime: number) {
    tempoPending = false;
    const elapsed = audibleTime - start;
    const renderTime = context.currentTime;
    // Tempo input can arrive before the scheduler wakes to recover the next attack.
    recoverOverdueSuffix(queued + 1, renderTime);
    const render = renderTime - start;
    const boundary = timeline.findIndex((note, index) => note.start >= elapsed
      && index >= queued
      && Math.min(note.end, note.start + 60 / bpm) > render + renderGuard);
    if (boundary < 0) return;
    timeline = changeTempo(timeline, timeline[boundary].start, bpm);
    if (boundary === queued) {
      setRelease(queued, start + Math.max(timeline[queued].start, render + renderGuard));
    }
    wakeScheduler?.();
  }

  if (adjustableTempo) {
    updateTempo = () => {
      const audibleTime = readOutputTime();
      if (audibleTime === undefined) {
        tempoPending = true;
        return;
      }
      retime(audibleTime);
    };
  }

  function followOutput() {
    if (current !== generation) return;
    const audibleTime = readOutputTime();
    if (audibleTime === undefined) {
      frame = requestAnimationFrame(followOutput);
      return;
    }
    if (tempoPending) retime(audibleTime);
    const elapsed = audibleTime - start;
    // After an interruption, the unqueued beats can still move.
    highlight(timeline.findIndex((note, index) => index <= queued
      && note.start <= elapsed && elapsed < note.end));
    if (queued < timeline.length - 1 || elapsed < timeline[timeline.length - 1].end) {
      frame = requestAnimationFrame(followOutput);
    } else {
      updateTempo = undefined;
      onComplete?.();
    }
  }
  followOutput();

  // The orbit's gain envelope can shorten the sample if its beat moves.
  for (let index = 0; index < timeline.length; index++) {
    const hap = timeline[index].event;
    if (!hap) {
      queued = index;
      continue;
    }
    // A fixed measure can queue future notes immediately on the audio clock.
    while (adjustableTempo && current === generation) {
      const running = context.state === 'running';
      if (running && tempoPending) updateTempo?.();
      const untilAttack = start + timeline[index].start - context.currentTime;
      if (running && untilAttack <= renderLookahead) break;
      await new Promise<void>(resolve => {
        const delay = running ? (untilAttack - renderLookahead) * 1000 : renderLookahead * 1000;
        const wake = () => {
          clearTimeout(timer);
          if (wakeScheduler === wake) wakeScheduler = undefined;
          resolve();
        };
        const timer = window.setTimeout(wake, Math.max(1, delay));
        wakeScheduler = wake;
      });
    }
    if (current !== generation) return;

    const orbit = index + 1;
    const event = hap.withValue(value => ({ ...value, orbit }));
    gate = getSuperdoughAudioController().getOrbit(orbit, [0, 1]).output.gain;
    const renderTime = context.currentTime;
    if (adjustableTempo || index === 0) recoverOverdueSuffix(index, renderTime);
    const note = timeline[index];
    const target = start + note.start;
    try {
      if (!adjustableTempo && target < renderTime + minimumLead) {
        throw new Error('Missed rhythm note scheduling deadline');
      }
      const playback = webaudioOutput(event, target - renderTime, secondsPerBeat,
        1 / (beatsPerMeasure * (note.end - note.start)), target);
      queued = index;
      setRelease(index, target);
      await playback;
    } catch (error) {
      if (current === generation) throw error;
      return;
    }
  }
}
