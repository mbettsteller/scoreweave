import { noteToMidi } from '@strudel/core';
import { getSound, loadWorklets, registerSound, registerSynthSounds } from '@strudel/webaudio';
import { writeMarimbaNote } from '../marimba';

let ready: Promise<void> | undefined;
const playable = new Set(['marimba', 'piano', 'bd', 'sd', 'hh', 'cp', 'sine', 'triangle', 'square', 'sawtooth', 'saw']);

export const editorSoundNames: readonly string[] = [...playable];

export function prepareEditorSounds(context: AudioContext) {
  return ready ??= initialize(context).catch(error => {
    ready = undefined;
    throw error;
  });
}

async function initialize(context: AudioContext) {
  registerSynthSounds();
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  writeMarimbaNote(buffer.getChannelData(0), 0, context.sampleRate, 'C4', 1);
  registerSound('marimba', (time, value, ended) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    const midi = typeof value.note === 'string' ? noteToMidi(value.note) : Number(value.note ?? 60);
    source.playbackRate.value = 2 ** ((midi - 60) / 12) * Math.abs(Number(value.speed ?? 1));
    source.addEventListener('ended', ended, { once: true });
    source.start(time + Number(value.nudge ?? 0));
    return { node: source, nodes: { source: [source] }, stop: when => source.stop(when) };
  });
  await loadWorklets();
}

export function canPlayEditorSound(sound: string) {
  return playable.has(sound.toLowerCase()) && Boolean(getSound(sound));
}
