import type { DrumLoop } from './drum-loop';
import { listKeptDrumLoops, type KeptDrumLoop } from './drum-storage';
import type { en } from './locales/en';
import { voicePictures } from './voice-pictures';

export function setupTuneDrums(
  row: HTMLFieldSetElement,
  copy: typeof en,
  onChange: (loop?: DrumLoop) => void,
) {
  row.querySelector('legend')!.textContent = copy.tune.drums;
  let visit = 0;
  let selected: DrumLoop | undefined;

  function option(entry?: KeptDrumLoop) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'tune-drums';
    radio.checked = entry === undefined;
    if (entry) radio.setAttribute('aria-label', copy.voiceKeeper.pictures[entry.picture]);
    radio.addEventListener('change', () => {
      selected = entry?.lines;
      onChange(selected);
    });
    label.append(radio, entry ? voicePictures[entry.picture] : copy.tune.noDrums);
    return label;
  }

  function reset() {
    visit++;
    selected = undefined;
    row.querySelectorAll('label').forEach(label => label.remove());
    row.append(option());
  }

  async function open() {
    reset();
    const current = visit;
    const entries = await listKeptDrumLoops().catch(() => []);
    if (current !== visit) return false;
    row.append(...entries.map(option));
    return entries.length > 0;
  }

  return { open, reset, current: () => selected };
}
