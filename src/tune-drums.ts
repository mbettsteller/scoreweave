import { getAudioContext } from '@strudel/webaudio';
import type { DrumLoop } from './drum-loop';
import { listKeptDrumLoops, type KeptDrumLoop } from './drum-storage';
import type { en } from './locales/en';
import { prepareTuneDrumMeasure } from './tune-audio';
import { voicePictures } from './voice-pictures';

type DrumOption = {
  label: HTMLLabelElement;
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
  opening?: { label: string; select: () => void },
) {
  row.querySelector('legend')!.textContent = copy.tune.drums;
  let visit = 0;
  let selected: DrumOption | undefined;
  const options = new Map<number, DrumOption>();

  function option(text: string, select: () => void) {
    const label = document.createElement('label');
    label.className = 'loom-choice loom-choice-drums';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = row.id;
    radio.addEventListener('change', select);
    label.append(radio, text);
    return { label, radio, select };
  }

  const noDrums = option(copy.tune.noDrums, () => {
    selected = undefined;
    onChange();
  });
  const initial = opening ? option(opening.label, () => {
    selected = undefined;
    opening.select();
  }) : noDrums;
  initial.radio.checked = true;
  if (opening) row.append(initial.label);
  row.append(noDrums.label);

  function addKeptOption(entry: KeptDrumLoop) {
    const { radio, label } = option(voicePictures[entry.picture], () => {
      selected = choice;
      onChange(choice.buffer);
    });
    const choice: DrumOption = { label, radio, loop: entry.lines };
    radio.disabled = true;
    radio.setAttribute('aria-label', copy.voiceKeeper.pictures[entry.picture]);
    options.set(entry.id, choice);
    row.append(label);
  }

  function reset() {
    visit++;
    selected = undefined;
    for (const { label } of options.values()) label.remove();
    options.clear();
    initial.radio.checked = true;
  }

  async function open() {
    const current = ++visit;
    const entries = await listKeptDrumLoops().catch(() => undefined);
    if (current !== visit || !entries) return;
    const kept = new Set(entries.map(entry => entry.id));
    for (const [id, choice] of options) {
      if (kept.has(id)) continue;
      choice.label.remove();
      options.delete(id);
      if (selected === choice) {
        initial.radio.checked = true;
        initial.select();
      }
    }
    for (const entry of entries) {
      if (!options.has(entry.id)) addKeptOption(entry);
    }
    prepareOptions();
  }

  function prepareOptions() {
    for (const [id, choice] of options) {
      if (choice.buffer || choice.preparing) continue;
      choice.preparing = true;
      void prepareTuneDrumMeasure(getAudioContext(), choice.loop).then(buffer => {
        if (options.get(id) !== choice) return;
        choice.buffer = buffer;
        choice.radio.disabled = false;
      }).catch(error => {
        if (options.get(id) === choice) onError(error);
      }).finally(() => { choice.preparing = false; });
    }
  }

  return { open, reset, prepareOptions, current: () => selected?.loop };
}
