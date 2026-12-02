import type { SampleBank } from '@strudel/webaudio';
import type { editorSampleNames } from './sound-names';
import c4 from '../../tools/demo-audio/piano-c4.wav?url';
import ds4 from '../assets/piano-ds4.wav?url';
import fs4 from '../assets/piano-fs4.wav?url';
import a4 from '../assets/piano-a4.wav?url';
import c5 from '../assets/piano-c5.wav?url';

const drumFiles = import.meta.glob<string>('../assets/learning-editor/drums/*/*.wav', {
  eager: true, import: 'default', query: '?url',
});
const marimbaFiles = import.meta.glob<string>('../assets/learning-editor/marimba/*.wav', {
  eager: true, import: 'default', query: '?url',
});

// The upstream Uzu map orders each bank by the numeric prefixes in the filenames.
function drumBank(sound: string) {
  return Object.keys(drumFiles)
    .filter(path => path.startsWith(`../assets/learning-editor/drums/${sound}/`))
    .sort()
    .map(path => drumFiles[path]);
}

export const editorSampleBanks = {
  bd: drumBank('bd'),
  sd: drumBank('sd'),
  hh: drumBank('hh'),
  cp: drumBank('cp'),
  // Preserve the order in Strudel's VCSL map for equidistant pitches.
  marimba: Object.fromEntries(['B2', 'B4', 'C2', 'C4', 'C6', 'F1', 'F3', 'F5', 'G2', 'G4']
    .map(note => [note, [marimbaFiles[`../assets/learning-editor/marimba/${note}.wav`]]])),
  piano: { C4: [c4], 'D#4': [ds4], 'F#4': [fs4], A4: [a4], C5: [c5] },
} satisfies Record<typeof editorSampleNames[number], SampleBank>;
