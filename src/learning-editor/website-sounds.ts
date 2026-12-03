import { noteToMidi, Pattern, valueToMidi } from '@strudel/core';
import { getSampleBuffer, soundMap, type SampleBank } from '@strudel/webaudio';
import { bundledSoundName } from './sound-names';

// The pinned website defines this control in website/src/repl/piano.mjs.
const maxPanPitch = noteToMidi('C8');

Pattern.prototype.piano = function () {
  return this.clip(1).s('piano').release(0.1).fmap(raw => {
    const value = raw as { pan?: number };
    const position = Math.min(Math.round(valueToMidi(value)) / maxPanPitch, 1);
    return { ...value, pan: (value.pan || 1) * (position * 0.5 + 0.25) };
  });
};

export async function getEditorSampleDuration(sound: string, n = 0) {
  const name = sound.toLowerCase();
  const sounds = soundMap.get();
  const entry = sounds[name] ?? sounds[bundledSoundName(name)];
  const samples = entry?.data.samples as SampleBank | undefined;
  if (!samples) throw new Error(`The sound “${sound}” has no loaded sample map.`);
  const { buffer } = await getSampleBuffer({ s: name, n }, samples);
  return buffer.duration;
}
