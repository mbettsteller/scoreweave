import type { en } from './locales/en';
import { pitchName } from './naming';
import { rhythmMeasure, type RhythmMeasure, type RhythmPitch } from './rhythm';
import { drawRhythmMeasure } from './staff';
import { setupStaffPitchControls } from './staff-pitch-controls';

export function setupPitchChange(rhythmCopy: typeof en.rhythm, language: string) {
  const copy = rhythmCopy.pitchChange;
  const section = document.querySelector<HTMLElement>('#pitch-change')!;
  const staff = section.querySelector<HTMLDivElement>('#pitch-change-staff')!;
  const art = section.querySelector<HTMLDivElement>('#pitch-change-staff-art')!;
  const up = section.querySelector<HTMLButtonElement>('#pitch-change-up')!;
  const down = section.querySelector<HTMLButtonElement>('#pitch-change-down')!;
  const fresh = section.querySelector<HTMLButtonElement>('#reset-pitch-change')!;
  const status = section.querySelector<HTMLElement>('#pitch-change-note-status')!;
  section.querySelector('#pitch-change-heading')!.textContent = copy.heading;
  section.querySelector('#pitch-change-instruction')!.textContent = copy.instruction;
  up.setAttribute('aria-label', copy.up);
  down.setAttribute('aria-label', copy.down);
  fresh.textContent = copy.fresh;
  staff.setAttribute('aria-label', rhythmCopy.measure(rhythmMeasure.map(pitch =>
    pitch ? rhythmCopy.quarterNote : rhythmCopy.quarterRest,
  )));

  let measure: RhythmMeasure = rhythmMeasure;
  let selected: number | undefined;
  let moved = false;

  const notes = rhythmMeasure.flatMap((pitch, beat) => {
    if (!pitch) return [];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'staff-note';
    button.addEventListener('click', () => {
      selected = beat;
      updateControls();
    });
    staff.append(button);
    return { beat, button };
  });

  const updatePitchControls = setupStaffPitchControls({
    scope: section,
    up,
    down,
    selectedPitch: () => selected === undefined ? undefined : measure[selected],
    movePitch,
  });

  function updateControls() {
    for (const { beat, button } of notes) {
      const pressed = beat === selected;
      const label = rhythmCopy.beat(beat + 1, pitchName(measure[beat]!, language), false);
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(pressed));
      button.disabled = moved && !pressed;
      if (pressed) status.textContent = label;
    }
    updatePitchControls();
    fresh.disabled = selected === undefined;
  }

  function drawMeasure() {
    const positions = drawRhythmMeasure(art, measure);
    for (const { beat, button } of notes) {
      const { x, y } = positions[beat];
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
    }
    updateControls();
  }

  function movePitch(pitch: RhythmPitch) {
    if (selected === undefined) return;
    const focused = document.activeElement;
    const edited = [...measure];
    edited[selected] = pitch;
    measure = edited;
    moved = true;
    drawMeasure();
    if ((focused === up && up.disabled) || (focused === down && down.disabled)) {
      notes.find(note => note.beat === selected)?.button.focus();
    }
  }

  function reset() {
    measure = rhythmMeasure;
    selected = undefined;
    moved = false;
    status.textContent = '';
    drawMeasure();
  }

  fresh.addEventListener('click', () => {
    reset();
    notes[0].button.focus();
  });

  return reset;
}
