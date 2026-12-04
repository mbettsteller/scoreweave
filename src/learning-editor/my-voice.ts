import {
  getADSRValues, getAudioContext, getFrequencyFromValue, getParamADSR, onceEnded, registerSound, releaseAudioNode,
} from '@strudel/webaudio';
import { listKeptVoices } from '../voice-storage';
import { renderVoiceSound } from '../voice-sound';
import { selectedVoiceId } from '../selected-voice';
import { voiceCodeName, voiceCodeNames } from '../voice-pictures';
import type { VoiceSound } from '../voice-sound';

export const myVoiceName = 'my_voice';
const c4Frequency = 261.6256;

let saved: VoiceSound | undefined;
let keptByName = new Map<string, VoiceSound>();
let rendered = new Map<string, { sampleRate: number; buffer: AudioBuffer }>();

/** Every voice name that plays in code; a share link swaps all of them for piano. */
export const voiceNamesInCode = (): string[] => [myVoiceName, ...keptByName.keys()];

export const hasSavedMyVoice = () => saved !== undefined;
/** Names such as `voice_cat` of the voices kept on this device, as last read. */
export const keptVoiceNames = (): ReadonlySet<string> => new Set(keptByName.keys());

/**
 * Reads the kept Voice Sounds from the device. Each plays by the name of its picture, and `my_voice` is the voice
 * the learner selected (the newest one before any choice). Without a kept voice, all names stay silent.
 */
export async function refreshMyVoice() {
  try {
    const kept = await listKeptVoices();
    const chosen = kept.find(entry => entry.id === selectedVoiceId());
    const newest = kept.reduce<(typeof kept)[number] | undefined>((latest, entry) => !latest || entry.id > latest.id ? entry : latest,
      undefined);
    saved = (chosen ?? newest)?.sound;
    keptByName = new Map(kept.map(entry => [voiceCodeName(entry.picture), entry.sound]));
  } catch {
    saved = undefined;
    keptByName = new Map();
  }
  rendered = new Map();
}

function voiceBuffer(context: AudioContext, name: string) {
  const sound = name === myVoiceName ? saved : keptByName.get(name);
  if (!sound) return;
  if (rendered.get(name)?.sampleRate !== context.sampleRate) {
    // Rendered at C4: the saved sound plays unchanged there, and notes resample it.
    const frames = renderVoiceSound(sound, context.sampleRate, 'C4');
    if (!frames.length) return;
    const buffer = context.createBuffer(1, frames.length, context.sampleRate);
    buffer.copyToChannel(frames, 0);
    rendered.set(name, { sampleRate: context.sampleRate, buffer });
  }
  return rendered.get(name)?.buffer;
}

function registerVoice(name: string) {
  registerSound(name, (time, value, onended) => {
    const context = getAudioContext();
    const buffer = voiceBuffer(context, name);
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
}

for (const name of [myVoiceName, ...voiceCodeNames]) registerVoice(name);
