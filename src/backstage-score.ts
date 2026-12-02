import type { en } from './locales/en';
import { pitchName } from './naming';
import { beatsPerMeasure, cMajorPitches, type CMajorPitch } from './phrase';
import { drawBackstageMeasure } from './staff';
import { setupStaffPitchControls } from './staff-pitch-controls';
import { tuneMeasures, type Tune, type TuneBeat } from './tune';
import type { SoundingTuneNote } from './tune-audio';

const openingPitches: readonly CMajorPitch[] = ['C4', 'E4', 'G4', 'A4', 'G4', 'F4', 'D4', 'C4'];

export function setupBackstageScore(
  score: HTMLElement,
  { backstage, tune: labels, rhythm }: typeof en,
  language: string,
  updateAudio: (tune: Tune) => void,
) {
  let tune: Tune = openingPitches.map(name => ({
    pitch: cMajorPitches.find(pitch => pitch.name === name)!,
    rest: false,
  }));
  let selected: number | undefined;
  let sounding: SoundingTuneNote | undefined;

  const editor = document.createElement('div');
  editor.className = 'backstage-score-controls';
  editor.hidden = true;
  const noteStatus = document.createElement('p');
  noteStatus.id = 'backstage-selected-beat';
  noteStatus.setAttribute('aria-live', 'polite');
  const up = pitchButton('↑', rhythm.pitchChange.comparisons.higher);
  const down = pitchButton('↓', rhythm.pitchChange.comparisons.lower);
  const toggleRest = document.createElement('button');
  toggleRest.type = 'button';
  toggleRest.addEventListener('click', () => {
    if (selected === undefined) return;
    const note = tune[selected];
    edit(selected, { ...note, rest: !note.rest });
  });
  editor.append(noteStatus, down, up, toggleRest);
  editor.setAttribute('role', 'group');
  editor.setAttribute('aria-labelledby', noteStatus.id);

  function pitchButton(symbol: string, label: string) {
    const button = document.createElement('button');
    button.type = 'button';
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = symbol;
    button.append(arrow, ` ${label}`);
    return button;
  }

  type Layout = {
    slot: HTMLDivElement;
    art: HTMLDivElement;
    width: number;
    staff?: ReturnType<typeof drawBackstageMeasure>;
    labels: HTMLElement[];
  };
  const layouts: Layout[] = tuneMeasures(tune).map(() => {
    const slot = document.createElement('div');
    slot.className = 'backstage-measure-slot';
    const art = document.createElement('div');
    art.className = 'backstage-measure';
    slot.append(art);
    score.append(slot);
    return { slot, art, width: 0, labels: [] };
  });
  const controls = tune.map((_, beat) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'backstage-beat';
    button.hidden = true;
    button.addEventListener('click', () => select(beat));
    button.addEventListener('keydown', event => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') select(beat);
    });
    layouts[measureAt(beat)].slot.append(button);
    return button;
  });

  function measureAt(beat: number) {
    return Math.floor(beat / beatsPerMeasure);
  }

  function beatLabel(beat: number) {
    const { pitch, rest } = tune[beat];
    const symbol = rest ? rhythm.quarterRest : pitchName(pitch, language);
    return labels.beat(measureAt(beat) + 1, beat % beatsPerMeasure + 1, symbol);
  }

  const updatePitchControls = setupStaffPitchControls({
    scope: score,
    up,
    down,
    selectedPitch: () => selected === undefined || tune[selected].rest ? undefined : tune[selected].pitch,
    movePitch: pitch => {
      if (selected === undefined) return;
      const focused = document.activeElement;
      edit(selected, { pitch, rest: false });
      if ((focused === up && up.disabled) || (focused === down && down.disabled)) {
        controls[selected].focus();
      }
    },
  });

  function select(beat: number) {
    selected = beat;
    const { slot } = layouts[measureAt(beat)];
    if (editor.parentElement !== slot) slot.append(editor);
    editor.hidden = false;
    updateSelection();
  }

  function updateSelection() {
    controls.forEach((button, beat) => {
      button.setAttribute('aria-label', beatLabel(beat));
      button.setAttribute('aria-pressed', String(beat === selected));
    });
    noteStatus.textContent = selected === undefined ? '' : beatLabel(selected);
    toggleRest.textContent = selected !== undefined && tune[selected].rest ? backstage.restoreNote : backstage.makeRest;
    updatePitchControls();
  }

  function edit(beat: number, value: TuneBeat) {
    tune = tune.map((note, index) => index === beat ? value : note);
    updateAudio(tune);
    drawMeasure(measureAt(beat));
    updateSelection();
  }

  const resize = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const index = layouts.findIndex(({ art }) => art === target);
      const layout = layouts[index];
      const width = Math.floor(contentRect.width);
      if (width <= 0 || layout.width === width) continue;
      layout.width = width;
      drawMeasure(index);
    }
  });
  layouts.forEach(({ art }) => resize.observe(art));

  function drawMeasure(index: number) {
    const layout = layouts[index];
    if (layout.width <= 0) return;
    const first = index * beatsPerMeasure;
    const measure = tuneMeasures(tune)[index];
    layout.staff = drawBackstageMeasure(layout.art, measure, layout.width);
    layout.labels = layout.staff.notes.map(({ element, x, y }, offset) => {
      const beat = first + offset;
      element.classList.add('backstage-note');
      element.setAttribute('data-note', String(beat + 1));
      const pitch = measure[offset];
      if (pitch) element.setAttribute('data-pitch', pitch.name);
      const label = document.createElement('span');
      label.className = 'backstage-pitch';
      controls[beat].style.setProperty('--note-y', `${y}px`);
      label.style.left = controls[beat].style.left = `${x}px`;
      label.textContent = pitch ? pitchName(pitch, language) : labels.rest;
      label.setAttribute('aria-hidden', 'true');
      layout.art.append(label);
      return label;
    });
    drawSounding();
  }

  let ghost: SVGElement | undefined;
  function drawSounding() {
    ghost?.remove();
    ghost = undefined;
    for (const [measure, { labels, staff }] of layouts.entries()) {
      staff?.notes.forEach(({ element }, index) => {
        const beat = measure * beatsPerMeasure + index;
        const written = tune[beat];
        const played = sounding?.beat === beat ? sounding : undefined;
        const matches = Boolean(played && !written.rest && written.pitch.token === played.pitch.token);
        element.toggleAttribute('data-active', matches);
        labels[index].toggleAttribute('data-active', matches);
        if (played && !matches) {
          ghost = staff.drawSounding(index, played.pitch);
          ghost.classList.add('backstage-note');
          ghost.setAttribute('data-active', '');
          ghost.setAttribute('data-note', String(beat + 1));
          ghost.setAttribute('data-pitch', played.pitch.name);
        }
      });
    }
  }

  function follow(note?: SoundingTuneNote) {
    if (sounding?.beat === note?.beat && sounding?.pitch === note?.pitch) return;
    sounding = note;
    drawSounding();
  }

  function setEditable(editable: boolean) {
    score.setAttribute('role', editable ? 'group' : 'img');
    if (editable) score.removeAttribute('aria-description');
    else score.setAttribute('aria-description', labels.picture(tuneMeasures(tune).map(measure =>
      measure.map(pitch => pitch ? pitchName(pitch, language) : rhythm.quarterRest),
    )));
    controls.forEach(control => { control.hidden = !editable; });
    editor.hidden = !editable || selected === undefined;
    updateSelection();
  }

  return { current: () => tune, follow, setEditable };
}
