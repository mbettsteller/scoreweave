import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { prepareDrumMeasure } from './drum-measure';
import { downloadBlob } from './file-download';
import { beatsPerMeasure } from './phrase';
import { tuneBeatCount, tuneDuration, type Tune } from './tune';
import { renderTuneMelody } from './tune-audio';
import { prepareTuneInstrument, type TuneInstrument } from './tune-instruments';
import { createTuneTrack } from './tune-transport';
import { pcmWav } from './wav';

export async function downloadTune(tune: Tune, instrument: TuneInstrument, drums?: DrumLoop) {
  const context = getAudioContext();
  const [notes, drumBuffer] = await Promise.all([
    prepareTuneInstrument(context, instrument),
    drums ? prepareDrumMeasure(context, drums) : undefined,
  ]);
  const { sampleRate } = context;
  const mix = new OfflineAudioContext(1, Math.round(tuneDuration * sampleRate), sampleRate);
  createTuneTrack(mix.destination, 0, tuneBeatCount).replace(0, renderTuneMelody(mix, tune, notes), tuneBeatCount);
  if (drumBuffer) {
    createTuneTrack(mix.destination, 0, tuneBeatCount).replace(0, drumBuffer, beatsPerMeasure);
  }
  const rendered = await mix.startRendering();
  downloadBlob(pcmWav(rendered.getChannelData(0), sampleRate), 'scoreweave-tune.wav');
}
