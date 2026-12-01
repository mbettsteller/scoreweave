import { getAudioContext } from '@strudel/webaudio';
import type { WrittenPitch } from './naming';
import { loadPianoSample, pianoRelease } from './piano';
import { tuneBeatDuration } from './tune';
import { prepareTuneInstrument, type TuneInstrument } from './tune-instruments';

const accidentals = { flat: 'b', sharp: '#', 'double-flat': 'bb', 'double-sharp': '##' };
const auditionGain = 0.4;

async function prepareAudition(context: AudioContext, pitch: WrittenPitch, instrument: TuneInstrument) {
  const accidental = pitch.accidental ? accidentals[pitch.accidental] : '';
  const note = `${pitch.step.toLowerCase()}${accidental}${pitch.octave}`;
  const notes = await prepareTuneInstrument(context, instrument).catch(() => undefined);
  const samples = notes?.get(note);
  if (samples?.length) {
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    return { buffer, playbackRate: 1, duration: buffer.duration };
  }
  const { buffer, playbackRate } = await loadPianoSample({ note });
  return { buffer, playbackRate, duration: Math.min(tuneBeatDuration, buffer.duration / playbackRate) };
}

export function createTuneAudition() {
  let generation = 0;
  let playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;

  function stop() {
    generation++;
    playing?.source.stop();
    playing?.gain.disconnect();
    playing = undefined;
  }

  async function play(pitch: WrittenPitch, instrument: TuneInstrument) {
    stop();
    const request = generation;
    const context = getAudioContext();
    try {
      const resume = context.state === 'running' ? undefined : context.resume();
      const [{ buffer, playbackRate, duration }] = await Promise.all([
        prepareAudition(context, pitch, instrument), resume,
      ]);
      if (request !== generation) return;

      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;
      const start = context.currentTime;
      const end = start + duration;
      gain.gain.setValueAtTime(auditionGain, start);
      gain.gain.setValueAtTime(auditionGain, Math.max(start, end - pianoRelease));
      gain.gain.linearRampToValueAtTime(0, end);
      source.connect(gain).connect(context.destination);
      source.addEventListener('ended', () => {
        source.disconnect();
        gain.disconnect();
        if (playing?.source === source) playing = undefined;
      }, { once: true });
      playing = { source, gain };
      source.start(start);
      source.stop(end);
    } catch (error) {
      if (request === generation) throw error;
    }
  }

  return { play, stop };
}
