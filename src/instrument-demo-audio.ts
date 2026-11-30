import { getAudioContext } from '@strudel/webaudio';
import { createOutputClock } from './output-clock';
import { renderVoiceSound, type VoiceSound } from './voice-sound';
import { demoMelody, type DemoPitch } from './instrument-demo-score';
import { loadClip, loadMelody, melodyTimeline, startMelody, type DemoInstrument, type MelodyEvent, type MelodySelection } from './melody-audio';
import accompanimentUrl from './assets/demo-accompaniment.wav?url';

const startLead = 0.06;

export type { DemoInstrument } from './melody-audio';

export function createInstrumentDemoAudio(
  follow: (event?: MelodyEvent) => void,
  followKeys: (pitches: readonly DemoPitch[]) => void,
) {
  let generation = 0;
  let releasePlayback: (() => void) | undefined;
  let switchMelody: ((selection: MelodySelection) => void) | undefined;
  let accompanimentLoading: Promise<AudioBuffer> | undefined;
  let output: GainNode | undefined;
  let instrument: DemoInstrument = 'piano';
  let voice: VoiceSound | undefined;
  let preview: AudioBufferSourceNode | undefined;
  const keySources = new Map<DemoPitch, { source: AudioBufferSourceNode; start: number; end: number }>();
  let keyGeneration = 0;
  let keyFrame: number | undefined;

  function stopPreview() {
    preview?.stop();
    preview?.disconnect();
    preview = undefined;
  }

  async function previewVoice(sound: VoiceSound) {
    stopPreview();
    const context = getAudioContext();
    const source = createVoiceSource(context, sound);
    if (!source) return;
    source.addEventListener('ended', () => {
      source.disconnect();
      if (preview === source) preview = undefined;
    }, { once: true });
    preview = source;
    source.start();
    await context.resume();
  }

  function stop() {
    generation++;
    stopPreview();
    stopVoiceKeys();
    releasePlayback?.();
    releasePlayback = undefined;
    switchMelody = undefined;
    follow();
  }

  function select(next: DemoInstrument, sound?: VoiceSound) {
    if (voice !== sound || (instrument === 'voice' && next !== 'voice')) stopVoiceKeys();
    if (voice !== sound) {
      voice = sound;
      if (!sound) stopPreview();
    }
    instrument = next;
    switchMelody?.({ instrument, voice });
  }

  function getOutput(context: AudioContext) {
    if (!output) {
      output = context.createGain();
      output.connect(context.destination);
    }
    return output;
  }

  function createVoiceSource(context: AudioContext, sound: VoiceSound, pitch?: DemoPitch, gate?: number) {
    const frames = renderVoiceSound(sound, context.sampleRate, pitch, gate);
    if (frames.length === 0) return;
    const buffer = context.createBuffer(1, frames.length, context.sampleRate);
    buffer.copyToChannel(frames, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(getOutput(context));
    return source;
  }

  function stopVoiceKeys() {
    keyGeneration++;
    if (keyFrame !== undefined) cancelAnimationFrame(keyFrame);
    keyFrame = undefined;
    for (const { source } of keySources.values()) {
      source.stop();
      source.disconnect();
    }
    keySources.clear();
    followKeys([]);
  }

  async function playVoiceKey(pitch: DemoPitch) {
    if (!voice || instrument !== 'voice') return;
    const sound = voice;
    const current = keyGeneration;
    const context = getAudioContext();
    if (context.state !== 'running') {
      try {
        await context.resume();
      } catch (error) {
        if (current === keyGeneration) throw error;
        return;
      }
    }
    if (current !== keyGeneration) return;
    const source = createVoiceSource(context, sound, pitch);
    if (!source) return;
    const previous = keySources.get(pitch);
    previous?.source.stop();
    previous?.source.disconnect();
    source.addEventListener('ended', () => source.disconnect(), { once: true });
    const start = context.currentTime;
    source.start(start);
    keySources.set(pitch, { source, start, end: start + source.buffer!.duration });

    if (keyFrame !== undefined) return;
    const readOutputTime = createOutputClock(context);
    function followKeyOutput() {
      const time = readOutputTime();
      const pitches: DemoPitch[] = [];
      for (const [key, note] of keySources) {
        if (time === undefined) break;
        if (time >= note.end) keySources.delete(key);
        else if (time >= note.start) pitches.push(key);
      }
      followKeys(pitches);
      keyFrame = keySources.size > 0 ? requestAnimationFrame(followKeyOutput) : undefined;
    }
    keyFrame = requestAnimationFrame(followKeyOutput);
  }

  async function startPlayback(
    schedule: (context: AudioContext, melody: Awaited<ReturnType<typeof loadMelody>>, accompaniment: AudioBuffer) => void,
  ) {
    stop();
    const current = generation;
    const context = getAudioContext();
    accompanimentLoading ??= loadClip(context, accompanimentUrl).catch(error => {
      accompanimentLoading = undefined;
      throw error;
    });

    try {
      const [melody, accompaniment] = await Promise.all([loadMelody(context), accompanimentLoading, context.resume()]);
      if (current === generation) schedule(context, melody, accompaniment);
    } catch (error) {
      if (current === generation) throw error;
    }
  }

  function play() {
    return startPlayback((context, melody, accompaniment) => {
      const selection = { instrument, voice };
      melody.buffer({ instrument: 'marimba' });
      melody.buffer(selection);
      const bus = getOutput(context);
      const start = context.currentTime + startLead;
      const player = startMelody(context, bus, melody, start, accompaniment.duration, selection, { follow });
      const backing = context.createBufferSource();
      backing.buffer = accompaniment;
      backing.loop = true;
      backing.connect(bus);
      backing.start(start);
      switchMelody = player.select;
      releasePlayback = () => {
        player.stop();
        backing.stop();
        backing.disconnect();
      };
    });
  }

  function playNote(index: number, finished: () => void) {
    return startPlayback((context, melody) => {
      const note = melodyTimeline[index];
      const duration = note.end - note.start;
      const voiceSource = instrument === 'voice' && voice
        ? createVoiceSource(context, voice, demoMelody[index].pitch, duration)
        : undefined;
      const chosenInstrument = instrument === 'voice' && !voiceSource ? 'piano' : instrument;
      const source = voiceSource ?? context.createBufferSource();
      const start = context.currentTime + startLead;
      if (voiceSource) {
        voiceSource.addEventListener('ended', () => voiceSource.disconnect(), { once: true });
        voiceSource.start(start);
      } else {
        source.buffer = melody.buffer({ instrument: chosenInstrument })!;
        source.connect(getOutput(context));
        source.start(start, note.start, duration);
      }

      const readOutputTime = createOutputClock(context);
      let frame = 0;
      function followOutput() {
        const time = readOutputTime();
        if (time !== undefined && time >= start + duration) {
          // End the visual feedback at the gate while the rendered effect tail plays out.
          if (voiceSource) follow();
          else stop();
          finished();
          return;
        }
        if (time !== undefined && time >= start) follow({ index, instrument: chosenInstrument });
        frame = requestAnimationFrame(followOutput);
      }

      releasePlayback = () => {
        cancelAnimationFrame(frame);
        source.stop();
        source.disconnect();
      };
      followOutput();
    });
  }

  return { play, playNote, stop, select, previewVoice, playVoiceKey };
}
