import { getAudioContext } from '@strudel/webaudio';
import { createOutputClock } from './output-clock';
import { drumMeasureDuration, drumStepCount, drumSteps, type DrumLoop } from './drum-loop';
import { createDrumMeasureSource, drumStepDuration, getDrumRenderer } from './drum-measure';
import { loadMelody, startMelody, type MelodySelection } from './melody-audio';

const startLead = 0.06;
type Steps = ReturnType<typeof drumSteps>;
type Output = { loop: DrumLoop; step?: number; hits: Steps[number] };
type MelodyBuffers = Awaited<ReturnType<typeof loadMelody>>;

export function createDrumLoopAudio(follow: (output?: Output) => void) {
  let generation = 0;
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
    const pending = getDrumRenderer(getAudioContext()).prepare(steps);
    if (pending) {
      const current = generation;
      try {
        await pending;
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

  async function render(editorLoop: DrumLoop, editorMelody?: MelodySelection) {
    const { loop, melody } = audibleArrangement?.() ?? { loop: editorLoop, melody: editorMelody };
    const context = getAudioContext();
    const steps = drumSteps(loop);
    const renderer = getDrumRenderer(context);
    const [, melodyBuffers] = await Promise.all([
      renderer.prepare(steps),
      melody ? loadMelody(context) : undefined,
    ]);
    const duration = 4 * drumMeasureDuration;
    const { sampleRate } = context;
    const mix = new OfflineAudioContext(1, Math.round(duration * sampleRate), sampleRate);
    const drums = createDrumMeasureSource(mix, renderer.render(steps));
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
    const renderer = getDrumRenderer(context);
    try {
      const ready = Promise.all([renderer.prepare(steps), context.resume()]);
      // A later edit can retry any sample whose speculative fetch failed.
      void renderer.prefetch();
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
    const renderer = getDrumRenderer(context);
    const initialBuffer = renderer.render(initialSteps);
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
      const source = createDrumMeasureSource(context, buffer);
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
        const step = Math.floor(measureTime / drumStepDuration) % drumStepCount;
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
      const buffer = renderer.render(steps);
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
