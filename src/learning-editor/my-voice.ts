import {
  getADSRValues, getAudioContext, getFrequencyFromValue, getParamADSR, onceEnded, registerSound, releaseAudioNode,
} from '@strudel/webaudio';
import { listKeptVoices } from '../voice-storage';
import { renderVoiceSound } from '../voice-sound';
import type { VoiceSound } from '../voice-sound';

export const myVoiceName = 'my_voice';
const c4Frequency = 261.6256;

let saved: VoiceSound | undefined;
let rendered: { sampleRate: number; buffer: AudioBuffer } | undefined;

/** Every voice name that plays in code; a share link swaps all of them for piano. */
export const voiceNamesInCode = (): string[] => [myVoiceName];

export const hasSavedMyVoice = () => saved !== undefined;

/** Reads the newest kept Voice Sound from the device. Without one, `my_voice` stays silent. */
export async function refreshMyVoice() {
  try {
    const kept = await listKeptVoices();
    saved = kept.reduce<(typeof kept)[number] | undefined>((newest, entry) => !newest || entry.id > newest.id ? entry : newest,
      undefined)?.sound;
  } catch {
    saved = undefined;
  }
  rendered = undefined;
}

function voiceBuffer(context: AudioContext) {
  if (!saved) return;
  if (rendered?.sampleRate !== context.sampleRate) {
    // Rendered at C4: the saved sound plays unchanged there, and notes resample it.
    const frames = renderVoiceSound(saved, context.sampleRate, 'C4');
    if (!frames.length) return;
    const buffer = context.createBuffer(1, frames.length, context.sampleRate);
    buffer.copyToChannel(frames, 0);
    rendered = { sampleRate: context.sampleRate, buffer };
  }
  return rendered.buffer;
}

registerSound(myVoiceName, (time, value, onended) => {
  const context = getAudioContext();
  const buffer = voiceBuffer(context);
  if (!buffer) return;
  const pitched = value.note !== undefined || value.freq !== undefined;
  const speed = Number(value.speed ?? 1);
  if (!speed) return;
  const rate = (pitched ? getFrequencyFromValue(value) / c4Frequency : 1) * Math.abs(speed);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const [attack, decay, sustain, release] = getADSRValues([value.attack, value.decay, value.sustain, value.release]);
  const envelope = context.createGain();
  source.connect(envelope);
  const played = buffer.duration / rate;
  const hold = time + (value.clip == null && value.release == null ? played : Number(value.duration));
  getParamADSR(envelope.gain, attack, decay, sustain, release, 0, 1, time, hold, 'linear');
  const out = context.createGain();
  envelope.connect(out);
  onceEnded(source, () => {
    releaseAudioNode(source);
    releaseAudioNode(envelope);
    releaseAudioNode(out);
    onended();
  });
  source.start(time);
  source.stop(hold + release + 0.01);
  return { node: out, nodes: { source: [source] }, stop: (end: number) => source.stop(end) };
}, { type: 'sample' });
