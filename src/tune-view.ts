import type { en } from './locales/en';
import { pitchName } from './naming';
import { beatsPerMeasure } from './phrase';
import type { RhythmPitch } from './rhythm';
import { drawTuneStaff } from './staff';
import { setupStaffPitchControls } from './staff-pitch-controls';
import { freshTune, tuneMeasures, type Tune, type TuneBeat } from './tune';
import { createTuneAudio } from './tune-audio';
import { setupTuneDrums } from './tune-drums';

export function setupTuneView(copy: typeof en, language: string, backToDemo: () => void) {
  const section = document.querySelector<HTMLElement>('#tune')!;
  const heading = section.querySelector<HTMLElement>('#tune-heading')!;
  const editor = section.querySelector<HTMLElement>('#tune-editor')!;
  const staff = editor.querySelector<HTMLElement>('#tune-staff')!;
  const art = section.querySelector<HTMLDivElement>('#tune-staff-art')!;
  const up = section.querySelector<HTMLButtonElement>('#tune-up')!;
  const down = section.querySelector<HTMLButtonElement>('#tune-down')!;
  const noteStatus = section.querySelector<HTMLElement>('#tune-note-status')!;
  const audioStatus = section.querySelector<HTMLElement>('#tune-audio-status')!;
  const play = section.querySelector<HTMLButtonElement>('#tune-play')!;
  const stop = section.querySelector<HTMLButtonElement>('#tune-stop')!;
  const back = section.querySelector<HTMLButtonElement>('#tune-back')!;
  const labels = copy.tune;
  heading.textContent = labels.heading;
  staff.setAttribute('aria-label', labels.staff);
  up.setAttribute('aria-label', copy.rhythm.pitchChange.up);
  down.setAttribute('aria-label', copy.rhythm.pitchChange.down);
  play.textContent = copy.instrumentDemo.play;
  stop.textContent = copy.instrumentDemo.stop;
  back.textContent = copy.instrumentDemo.back;

  let tune = freshTune();
  let selected: number | undefined;
  let active: number | undefined;
  const controls = tune.map((_, beat) => {
    const marker = document.createElement('span');
    marker.className = 'tune-sounding';
    marker.dataset.beat = String(beat + 1);
    marker.setAttribute('aria-hidden', 'true');
    const note = document.createElement('button');
    note.type = 'button';
    note.className = 'staff-note';
    note.addEventListener('click', () => {
      selected = beat;
      updatePitchControls();
      updateSelection();
    });
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'tune-toggle';
    toggle.setAttribute('role', 'switch');
    toggle.addEventListener('click', () => {
      if (selected === beat) selected = undefined;
      edit(beat, { ...tune[beat], rest: !tune[beat].rest });
    });
    staff.append(marker, note, toggle);
    return { marker, note, toggle };
  });

  function updateSelection() {
    controls.forEach(({ note }, beat) => note.setAttribute('aria-pressed', String(beat === selected)));
    noteStatus.textContent = selected === undefined ? '' : beatLabel(selected);
  }

  function beatLabel(index: number) {
    const { rest, pitch } = tune[index];
    return labels.beat(
      Math.floor(index / beatsPerMeasure) + 1,
      index % beatsPerMeasure + 1,
      rest ? labels.rest : pitchName(pitch, language),
    );
  }

  const updatePitchControls = setupStaffPitchControls({
    scope: editor,
    up,
    down,
    selectedPitch: () => selected === undefined ? undefined : tune[selected].pitch,
    movePitch,
  });

  const audio = createTuneAudio(beat => {
    if (beat === active) return;
    if (active !== undefined) controls[active].marker.removeAttribute('data-active');
    active = beat;
    if (active !== undefined) controls[active].marker.setAttribute('data-active', '');
  });
  const drums = setupTuneDrums(section.querySelector<HTMLFieldSetElement>('#tune-drums')!, copy, loop => {
    audioStatus.textContent = '';
    void audio.setDrumLoop(loop).catch(showAudioError);
  });

  function drawTune() {
    const positions = drawTuneStaff(art, tuneMeasures(tune));
    controls.forEach(({ marker, note, toggle }, beat) => {
      const label = beatLabel(beat);
      const { x, y } = positions[beat];
      marker.style.left = note.style.left = toggle.style.left = `${x}px`;
      marker.style.top = note.style.top = `${y}px`;
      note.hidden = tune[beat].rest;
      note.setAttribute('aria-label', label);
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('aria-checked', String(!tune[beat].rest));
      toggle.textContent = tune[beat].rest ? '–' : '♪';
    });
    updateSelection();
    updatePitchControls();
  }

  function edit(beat: number, value: TuneBeat) {
    const next = tune.slice();
    next[beat] = value;
    tune = next;
    audio.update(tune);
    drawTune();
  }

  function movePitch(pitch: RhythmPitch) {
    if (selected === undefined) return;
    const focused = document.activeElement;
    edit(selected, { ...tune[selected], pitch });
    if ((focused === up && up.disabled) || (focused === down && down.disabled)) {
      controls[selected].note.focus();
    }
  }

  function showAudioError(error: unknown) {
    console.error('Tune playback failed', error);
    audioStatus.textContent = copy.instrumentDemo.audioError;
  }

  function playTune() {
    audioStatus.textContent = '';
    void audio.play(tune).catch(showAudioError);
  }

  play.addEventListener('click', playTune);
  stop.addEventListener('click', audio.stop);
  back.addEventListener('click', () => {
    audio.stop();
    drums.reset();
    section.hidden = true;
    backToDemo();
  });
  window.addEventListener('pagehide', () => {
    audio.stop();
    drums.reset();
    void audio.setDrumLoop();
  });

  function open() {
    void audio.setDrumLoop();
    void drums.open().then(kept => {
      if (kept) return audio.prepareDrums();
    });
    tune = freshTune();
    selected = undefined;
    section.hidden = false;
    staff.parentElement!.scrollLeft = 0;
    document.title = `${labels.heading} · ScoreWeave`;
    drawTune();
    heading.focus();
    playTune();
  }

  return { open };
}
