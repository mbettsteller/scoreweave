import { writeMarimbaNote } from './marimba';
import { loadPianoSample, pianoRelease } from './piano';
import { cMajorPitches } from './phrase';
import { tuneBeatDuration } from './tune';
import { renderVoiceSound, type VoiceSound } from './voice-sound';

export type TuneInstrument = { name: 'piano' | 'marimba' } | { name: 'voice'; sound: VoiceSound };
export const tunePiano: TuneInstrument = { name: 'piano' };

export type TuneNotes = ReadonlyMap<string, Float32Array>;

let pianoNotes: Promise<TuneNotes> | undefined;

function prepareTunePiano(context: AudioContext): Promise<TuneNotes> {
  pianoNotes ??= Promise.all(cMajorPitches.map(async ({ token }) => {
    const { buffer, playbackRate } = await loadPianoSample({ note: token });
    const source = buffer.getChannelData(0);
    const frames = new Float32Array(Math.round(tuneBeatDuration * context.sampleRate));
    const step = playbackRate * buffer.sampleRate / context.sampleRate;
    const fade = pianoRelease * context.sampleRate;
    for (let frame = 0; frame < frames.length; frame++) {
      const position = frame * step;
      const before = Math.floor(position);
      if (before >= source.length) break;
      const fraction = position - before;
      const sample = source[before] * (1 - fraction) + (source[before + 1] ?? 0) * fraction;
      frames[frame] = sample * Math.min(1, (frames.length - 1 - frame) / fade);
    }
    return [token, frames] as const;
  })).then(entries => new Map(entries)).catch(error => {
    pianoNotes = undefined;
    throw error;
  });
  return pianoNotes;
}

type RenderedNotes = { sampleRate: number; notes: TuneNotes };
let marimbaNotes: RenderedNotes | undefined;
const voiceNotes = new WeakMap<VoiceSound, RenderedNotes>();

export async function prepareTuneInstrument(context: AudioContext, instrument: TuneInstrument): Promise<TuneNotes> {
  if (instrument.name === 'piano') return prepareTunePiano(context);
  const { sampleRate } = context;
  if (instrument.name === 'voice') {
    const cached = voiceNotes.get(instrument.sound);
    if (cached?.sampleRate === sampleRate) return cached.notes;
    const notes = new Map(cMajorPitches.map(({ name, token }) => [
      token, renderVoiceSound(instrument.sound, sampleRate, name, tuneBeatDuration),
    ]));
    voiceNotes.set(instrument.sound, { sampleRate, notes });
    return notes;
  }
  if (marimbaNotes?.sampleRate === sampleRate) return marimbaNotes.notes;
  const notes = new Map(cMajorPitches.map(({ name, token }) => {
    const frames = new Float32Array(Math.round(tuneBeatDuration * sampleRate));
    writeMarimbaNote(frames, 0, sampleRate, name, tuneBeatDuration);
    return [token, frames];
  }));
  marimbaNotes = { sampleRate, notes };
  return notes;
}
