import { getAudioContext, registerSampleSource } from '@strudel/webaudio';
import bd from './assets/drums/bd.wav?url';
import sd from './assets/drums/sd.wav?url';
import hh from './assets/drums/hh.wav?url';
import cp from './assets/drums/cp.wav?url';
import { createOutputClock } from './output-clock';
import { drumMeasureDuration, drumStepCount, drumSteps, type DrumLoop, type DrumSound } from './drum-loop';
import { loadMelody, startMelody, type MelodySelection } from './melody-audio';

const drumUrls = { bd, sd, hh, cp };
const levels = { bd: 0.58, sd: 0.51, hh: 0.30, cp: 0.46 };
for (const [sound, url] of Object.entries(drumUrls)) registerSampleSource(sound, [url]);

const stepDuration = drumMeasureDuration / drumStepCount;
const startLead = 0.06;
const peakLimit = 0.85;
const cutFade = 0.005;

async function loadDrum(context: AudioContext, sound: DrumSound) {
  const response = await fetch(drumUrls[sound]);
  if (!response.ok) throw new Error(`Drum sample request failed (${response.status})`);
  return context.decodeAudioData(await response.arrayBuffer());
}

type Steps = ReturnType<typeof drumSteps>;

function renderMeasure(context: AudioContext, samples: Map<DrumSound, AudioBuffer>, steps: Steps) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, Math.round(sampleRate * drumMeasureDuration), sampleRate);
  const output = buffer.getChannelData(0);
  steps.forEach((hits, step) => {
    const offset = Math.round(step * stepDuration * sampleRate);
    for (const { sound } of hits) {
      const input = samples.get(sound)!.getChannelData(0);
      const frames = Math.min(input.length, output.length - offset);
      const fadeFrames = frames < input.length ? Math.round(cutFade * sampleRate) : 0;
      for (let frame = 0; frame < frames; frame++) {
        const fade = fadeFrames === 0 ? 1 : Math.min(1, (frames - 1 - frame) / fadeFrames);
        output[offset + frame] += input[frame] * levels[sound] * fade;
      }
    }
  });
  let peak = 0;
  for (const sample of output) peak = Math.max(peak, Math.abs(sample));
  if (peak > peakLimit) {
    const gain = peakLimit / peak;
    for (let frame = 0; frame < output.length; frame++) output[frame] *= gain;
  }
  return buffer;
}

function measureSource(context: BaseAudioContext, buffer: AudioBuffer) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  // Preserve the 112 BPM measure length even when it falls between audio frames.
  source.playbackRate.value = buffer.duration / drumMeasureDuration;
  source.loop = true;
  return source;
}

type Output = { loop: DrumLoop; step?: number; hits: Steps[number] };
type MelodyBuffers = Awaited<ReturnType<typeof loadMelody>>;

export function createDrumLoopAudio(follow: (output?: Output) => void) {
  let generation = 0;
  const samples = new Map<DrumSound, AudioBuffer>();
  const loading = new Map<DrumSound, Promise<void>>();
  let release: (() => void) | undefined;
  let audibleArrangement: (() => { loop: DrumLoop; melody?: MelodySelection }) | undefined;
  let replace: ((loop: DrumLoop, steps: Steps) => void) | undefined;
  let changeMelody: ((selection?: MelodySelection) => void) | undefined;
  let melodyBuffers: MelodyBuffers | undefined;
  let requested: DrumLoop = [];
  let requestedMelody: MelodySelection | undefined;

  function stop() {
    generation++;
    release?.();
    release = undefined;
    replace = undefined;
    audibleArrangement = undefined;
    changeMelody = undefined;
    follow();
  }

  async function setLoop(loop: DrumLoop) {
    requested = loop;
    const schedule = replace;
    if (!schedule) return;
    const steps = drumSteps(loop);
    const missing = missingSamples(steps);
    if (missing.length > 0) {
      const current = generation;
      try {
        await loadSamples(getAudioContext(), missing);
      } catch (error) {
        if (current === generation && requested === loop) throw error;
        return;
      }
      if (current !== generation || requested !== loop) return;
    }
    schedule(loop, steps);
  }

  function setMelody(selection?: MelodySelection) {
    requestedMelody = selection;
    changeMelody?.(selection);
  }

  async function prepareMelody() {
    if (melodyBuffers) return;
    const buffers = await loadMelody(getAudioContext());
    buffers.buffer({ instrument: 'marimba' });
    melodyBuffers = buffers;
  }

  function missingSamples(steps: Steps) {
    const sounds = new Set(steps.flatMap(hits => hits.map(hit => hit.sound)));
    return [...sounds].filter(sound => !samples.has(sound));
  }

  async function loadSamples(context: AudioContext, sounds: DrumSound[]) {
    await Promise.all(sounds.map(sound => {
      let pending = loading.get(sound);
      if (!pending && !samples.has(sound)) {
        pending = loadDrum(context, sound).then(buffer => {
          samples.set(sound, buffer);
        }).finally(() => loading.delete(sound));
        loading.set(sound, pending);
      }
      return pending;
    }));
  }

  async function render(editorLoop: DrumLoop, editorMelody?: MelodySelection) {
    const { loop, melody } = audibleArrangement?.() ?? { loop: editorLoop, melody: editorMelody };
    const context = getAudioContext();
    const steps = drumSteps(loop);
    const [, melodyBuffers] = await Promise.all([
      loadSamples(context, missingSamples(steps)),
      melody ? loadMelody(context) : undefined,
    ]);
    const duration = 4 * drumMeasureDuration;
    const { sampleRate } = context;
    const mix = new OfflineAudioContext(1, Math.round(duration * sampleRate), sampleRate);
    const drums = measureSource(mix, renderMeasure(context, samples, steps));
    drums.connect(mix.destination);
    drums.start();

    const melodyBuffer = melody && melodyBuffers?.buffer(melody);
    if (melodyBuffer) {
      const source = mix.createBufferSource();
      source.buffer = melodyBuffer;
      source.playbackRate.value = melodyBuffer.duration / duration;
      source.connect(mix.destination);
      source.start();
    }
    return mix.startRendering();
  }

  async function play(loop: DrumLoop) {
    stop();
    requested = loop;
    const current = generation;
    const context = getAudioContext();
    const steps = drumSteps(loop);
    const needed = missingSamples(steps);
    const prefetch = (Object.keys(drumUrls) as DrumSound[])
      .filter(sound => !samples.has(sound) && !needed.includes(sound));
    try {
      const ready = Promise.all([loadSamples(context, needed), context.resume()]);
      // A later edit can retry any sample whose speculative fetch failed.
      void loadSamples(context, prefetch).catch(() => {});
      await ready;
      if (current !== generation) return;
      start(context, loop, steps);
    } catch (error) {
      if (current === generation) {
        stop();
        throw error;
      }
      return;
    }
    if (requested !== loop) await setLoop(requested);
  }

  function start(
    context: AudioContext,
    loop: DrumLoop,
    initialSteps: Steps,
  ) {
    const output = context.createGain();
    const initialBuffer = renderMeasure(context, samples, initialSteps);
    if (requestedMelody) melodyBuffers?.buffer(requestedMelody);
    const startTime = context.currentTime + startLead;
    const readOutputTime = createOutputClock(context);
    const changes: { at: number; loop: DrumLoop; steps: Steps; source: AudioBufferSourceNode }[] = [];
    let melody: {
      player: ReturnType<typeof startMelody>;
      level: GainNode;
      at: number;
      stopAt?: number;
    } | undefined;
    const melodyChanges: { at: number; selection?: MelodySelection }[] = [{ at: -Infinity }];
    let frame = 0;

    function removeMelodyChanges(at: number) {
      while ((melodyChanges.at(-1)?.at ?? -Infinity) >= at) melodyChanges.pop();
    }

    function scheduleMelodySelection(at: number, selection?: MelodySelection) {
      removeMelodyChanges(at);
      melodyChanges.push({ at, selection });
    }

    function currentMelody(time: number) {
      while (melodyChanges[1]?.at <= time) melodyChanges.shift();
      return melodyChanges[0].selection;
    }

    function playMelody(buffers: MelodyBuffers, selection: MelodySelection, at: number) {
      const level = context.createGain();
      level.connect(output);
      const player = startMelody(context, level, buffers, at, 4 * drumMeasureDuration, selection);
      melody = { player, level, at };
      scheduleMelodySelection(at, selection);
    }

    function releaseMelody() {
      melody?.player.stop();
      melody?.level.disconnect();
      melody = undefined;
    }

    function retireMelody() {
      if (melody?.stopAt !== undefined && melody.stopAt <= context.currentTime) releaseMelody();
    }

    function nextMeasure() {
      const rendered = context.currentTime - startTime;
      const measure = Math.max(1, Math.floor(rendered / drumMeasureDuration) + 1);
      return startTime + measure * drumMeasureDuration;
    }

    function schedule(loop: DrumLoop, steps: Steps, buffer: AudioBuffer, at: number) {
      const source = measureSource(context, buffer);
      source.connect(output);

      const previous = changes.at(-1);
      if (previous?.at === at) {
        previous.source.stop();
        previous.source.disconnect();
        changes.pop();
      }
      changes.at(-1)?.source.stop(at);
      source.start(at);
      changes.push({ at, loop, steps, source });
    }

    function currentDrums(time = startTime) {
      while (changes[1]?.at <= time) changes.shift()!.source.disconnect();
      return changes[0];
    }

    function followOutput() {
      retireMelody();
      const time = readOutputTime();
      const drums = currentDrums(time);
      if (time !== undefined) currentMelody(time);
      if (time === undefined || time < startTime) {
        follow({ loop: drums.loop, hits: [] });
      } else {
        const measureTime = time - drums.at;
        const step = Math.floor(measureTime / stepDuration) % drumStepCount;
        follow({ loop: drums.loop, step, hits: drums.steps[step] });
      }
      frame = requestAnimationFrame(followOutput);
    }

    schedule(loop, initialSteps, initialBuffer, startTime);
    audibleArrangement = () => {
      const time = readOutputTime();
      return { loop: currentDrums(time).loop, melody: currentMelody(time ?? -Infinity) };
    };
    if (requestedMelody && melodyBuffers) playMelody(melodyBuffers, requestedMelody, startTime);
    output.connect(context.destination);
    replace = (next, steps) => {
      const buffer = renderMeasure(context, samples, steps);
      schedule(next, steps, buffer, nextMeasure());
    };
    changeMelody = selection => {
      retireMelody();
      if (!selection) {
        if (!melody) return;
        const at = nextMeasure();
        if (melody.at === at) releaseMelody();
        else {
          melody.stopAt = at;
          melody.level.gain.setValueAtTime(0, at);
        }
        scheduleMelodySelection(at);
        return;
      }
      if (melody) {
        if (melody.stopAt !== undefined) {
          melody.level.gain.cancelScheduledValues(melody.stopAt);
          removeMelodyChanges(melody.stopAt);
          melody.stopAt = undefined;
        }
        scheduleMelodySelection(melody.player.select(selection), selection);
        return;
      }

      if (melodyBuffers) {
        melodyBuffers.buffer(selection);
        playMelody(melodyBuffers, selection, nextMeasure());
      }
    };
    release = () => {
      cancelAnimationFrame(frame);
      releaseMelody();
      output.disconnect();
      for (const { source } of changes) {
        source.stop();
        source.disconnect();
      }
    };
    followOutput();
  }

  return { play, setLoop, setMelody, stop, render, prepareMelody };
}
