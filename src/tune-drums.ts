import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { listKeptDrumLoops, type KeptDrumLoop } from './drum-storage';
import type { en } from './locales/en';
import { prepareTuneDrumMeasure } from './tune-audio';
import { voicePictures } from './voice-pictures';

type DrumOption = {
  radio: HTMLInputElement;
  loop: DrumLoop;
  buffer?: AudioBuffer;
  preparing?: boolean;
};

export function setupTuneDrums(
  row: HTMLFieldSetElement,
  copy: typeof en,
  onChange: (buffer?: AudioBuffer) => void,
  onError: (error: unknown) => void,
) {
  row.querySelector('legend')!.textContent = copy.tune.drums;
  let visit = 0;
  let selected: DrumLoop | undefined;
  let options: DrumOption[] = [];

  function option(entry?: KeptDrumLoop) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'tune-drums';
    radio.checked = entry === undefined;
    let choice: DrumOption | undefined;
    if (entry) {
      choice = { radio, loop: entry.lines };
      radio.disabled = true;
      radio.setAttribute('aria-label', copy.voiceKeeper.pictures[entry.picture]);
      options.push(choice);
    }
    radio.addEventListener('change', () => {
      selected = choice?.loop;
      onChange(choice?.buffer);
    });
    label.append(radio, entry ? voicePictures[entry.picture] : copy.tune.noDrums);
    return label;
  }

  function reset() {
    visit++;
    selected = undefined;
    options = [];
    row.querySelectorAll('label').forEach(label => label.remove());
    row.append(option());
  }

  async function open() {
    reset();
    const current = visit;
    const entries = await listKeptDrumLoops().catch(() => []);
    if (current !== visit) return;
    row.append(...entries.map(option));
    prepareOptions();
  }

  function prepareOptions() {
    const current = visit;
    for (const choice of options) {
      if (choice.buffer || choice.preparing) continue;
      choice.preparing = true;
      void prepareTuneDrumMeasure(getAudioContext(), choice.loop).then(buffer => {
        if (current !== visit) return;
        choice.buffer = buffer;
        choice.radio.disabled = false;
      }).catch(error => {
        if (current === visit) onError(error);
      }).finally(() => { choice.preparing = false; });
    }
  }

  return { open, reset, prepareOptions, current: () => selected };
}
