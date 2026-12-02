import { playRhythmMeasure, stopSound } from './audition';
import type { en } from './locales/en';
import { pitchName } from './naming';
import { cMajorPitches } from './phrase';
import { rhythmMeasure, type RhythmMeasure, type RhythmPitch } from './rhythm';
import { drawRhythmMeasure } from './staff';
import { setupStaffPitchControls } from './staff-pitch-controls';

const comparisons = ['higher', 'lower', 'same'] as const;
type Comparison = (typeof comparisons)[number];

export function setupPitchChange(
  rhythmCopy: typeof en.rhythm,
  language: string,
  clearSwapHighlight: () => void,
) {
  const copy = rhythmCopy.pitchChange;
  const section = document.querySelector<HTMLElement>('#pitch-change')!;
  const staff = section.querySelector<HTMLDivElement>('#pitch-change-staff')!;
  const art = section.querySelector<HTMLDivElement>('#pitch-change-staff-art')!;
  const up = section.querySelector<HTMLButtonElement>('#pitch-change-up')!;
  const down = section.querySelector<HTMLButtonElement>('#pitch-change-down')!;
  const fresh = section.querySelector<HTMLButtonElement>('#reset-pitch-change')!;
  const status = section.querySelector<HTMLElement>('#pitch-change-note-status')!;
  const prediction = section.querySelector<HTMLFieldSetElement>('#pitch-change-prediction')!;
  const choices = section.querySelector<HTMLElement>('#pitch-change-choices')!;
  const comparison = section.querySelector<HTMLElement>('#pitch-change-comparison')!;
  const stop = section.querySelector<HTMLButtonElement>('#pitch-change-stop')!;
  const retry = section.querySelector<HTMLButtonElement>('#pitch-change-retry')!;
  const original = section.querySelector<HTMLButtonElement>('#pitch-change-original')!;
  const changed = section.querySelector<HTMLButtonElement>('#pitch-change-edited')!;
  const audioStatus = section.querySelector<HTMLElement>('#pitch-change-audio-status')!;
  section.querySelector('#pitch-change-prompt')!.textContent = copy.prompt;
  section.querySelector('#pitch-change-heading')!.textContent = copy.heading;
  section.querySelector('#pitch-change-instruction')!.textContent = copy.instruction;
  up.setAttribute('aria-label', copy.up);
  down.setAttribute('aria-label', copy.down);
  fresh.textContent = copy.fresh;
  stop.textContent = rhythmCopy.stop;
  retry.textContent = rhythmCopy.replay;
  original.textContent = copy.original;
  changed.textContent = copy.changed;
  staff.setAttribute('aria-label', rhythmCopy.measure(rhythmMeasure.map(pitch =>
    pitch ? rhythmCopy.quarterNote : rhythmCopy.quarterRest,
  )));

  let measure: RhythmMeasure = rhythmMeasure;
  let selected: number | undefined;
  let moved = false;
  let guess: Comparison | undefined;
  let completed = false;
  let playingFrom: HTMLButtonElement | undefined;

  const notes: { beat: number; button: HTMLButtonElement }[] = [];
  const beats = rhythmMeasure.map((pitch, beat) => {
    if (!pitch) {
      const rest = document.createElement('span');
      rest.className = 'staff-note rhythm-beat';
      rest.dataset.beat = String(beat + 1);
      rest.setAttribute('data-rest', '');
      staff.append(rest);
      return rest;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'staff-note';
    button.dataset.beat = String(beat + 1);
    button.addEventListener('click', () => {
      selected = beat;
      updateControls();
    });
    notes.push({ beat, button });
    staff.append(button);
    return button;
  });

  for (const choice of comparisons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'loom-choice';
    button.textContent = copy.comparisons[choice];
    button.addEventListener('click', () => {
      guess = choice;
      playPrediction();
    });
    choices.append(button);
  }

  const updatePitchControls = setupStaffPitchControls({
    scope: section,
    up,
    down,
    selectedPitch: () => selected === undefined || guess ? undefined : measure[selected],
    movePitch,
  });

  function updateControls(displayed = measure) {
    for (const { beat, button } of notes) {
      const pressed = beat === selected;
      const label = rhythmCopy.beat(beat + 1, pitchName(displayed[beat]!, language), false);
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(pressed));
      button.disabled = Boolean(guess) || (moved && !pressed);
      if (pressed && playingFrom !== original && status.textContent !== label) status.textContent = label;
    }
    updatePitchControls();
    prediction.hidden = selected === undefined || Boolean(guess);
    fresh.disabled = selected === undefined;
    stop.hidden = !playingFrom;
    retry.hidden = !guess || completed || Boolean(playingFrom);
    original.hidden = changed.hidden = !completed;
    original.disabled = changed.disabled = Boolean(playingFrom);
  }

  function drawMeasure(displayed = measure) {
    const positions = drawRhythmMeasure(art, displayed);
    positions.forEach(({ x, y }, beat) => {
      beats[beat].style.left = `${x}px`;
      beats[beat].style.top = `${y}px`;
    });
    updateControls(displayed);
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

  let active = -1;
  function highlight(index: number) {
    if (active === index) return;
    beats[active]?.removeAttribute('data-active');
    active = index;
    beats[index]?.setAttribute('data-active', '');
  }

  function clearPlayback() {
    if (!playingFrom) return;
    const origin = playingFrom;
    const restoreFocus = document.activeElement === stop;
    playingFrom = undefined;
    highlight(-1);
    if (origin === original) drawMeasure();
    else updateControls();
    if (restoreFocus) (origin === retry && completed ? changed : origin).focus();
  }

  function stopPlayback() {
    if (!playingFrom) return;
    stopSound();
    clearPlayback();
  }

  function playMeasure(played: RhythmMeasure, origin: HTMLButtonElement, onComplete?: () => void) {
    if (playingFrom) return;
    clearSwapHighlight();
    playingFrom = origin;
    audioStatus.textContent = '';
    if (origin === original) drawMeasure(played);
    else updateControls();
    stop.focus();
    void playRhythmMeasure(highlight, played, () => {
      onComplete?.();
      clearPlayback();
    }).catch(error => {
      stopPlayback();
      console.error('Audio playback failed', error);
      audioStatus.textContent = rhythmCopy.audioError;
    });
  }

  function playPrediction() {
    if (!guess) return;
    const chosen = guess;
    const first = cMajorPitches.findIndex(pitch => pitch === measure[0]);
    const second = cMajorPitches.findIndex(pitch => pitch === measure[2]);
    const actual = second > first ? 'higher' : second < first ? 'lower' : 'same';
    playMeasure(measure, retry, () => {
      completed = true;
      comparison.textContent = rhythmCopy.compare(copy.result[chosen], copy.result[actual]);
    });
  }

  function reset() {
    stopPlayback();
    completed = false;
    guess = undefined;
    comparison.textContent = '';
    audioStatus.textContent = '';
    measure = rhythmMeasure;
    selected = undefined;
    moved = false;
    status.textContent = '';
    drawMeasure();
  }

  stop.addEventListener('click', stopPlayback);
  retry.addEventListener('click', playPrediction);
  original.addEventListener('click', () => playMeasure(rhythmMeasure, original));
  changed.addEventListener('click', () => playMeasure(measure, changed));
  fresh.addEventListener('click', () => {
    reset();
    notes[0].button.focus();
  });

  return { clearPlayback, reset };
}
