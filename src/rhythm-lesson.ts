import { de } from './locales/de';
import { en } from './locales/en';
import { playRhythmMeasure, rhythmPattern, stopSound } from './audition';
import { languageFor } from './naming';
import { rhythmMeasure, type RhythmMeasure } from './rhythm';
import { drawRhythmMeasure } from './staff';
import { setupRhythmPractice } from './rhythm-practice';
import { setupPitchChange } from './pitch-change';
import { productName } from './product';

export function setupRhythmLesson() {
  const language = languageFor(navigator.language);
  const copy = (language === 'de' ? de : en).rhythm;
  const lesson = document.querySelector<HTMLElement>('#rhythm-lesson')!;
  const heading = document.querySelector<HTMLElement>('#rhythm-heading')!;
  const staff = document.querySelector<HTMLDivElement>('#rhythm-staff')!;
  const staffArt = document.querySelector<HTMLDivElement>('#rhythm-staff-art')!;
  const play = document.querySelector<HTMLButtonElement>('#play-measure')!;
  const preview = document.querySelector<HTMLElement>('#rhythm-preview')!;
  const stop = document.querySelector<HTMLButtonElement>('#stop-measure')!;
  const status = document.querySelector<HTMLElement>('#rhythm-audio-status')!;
  const pattern = document.querySelector<HTMLElement>('#rhythm-pattern')!;
  const prediction = document.querySelector<HTMLFormElement>('#rhythm-prediction')!;
  const fieldset = document.querySelector<HTMLFieldSetElement>('#rhythm-prediction-fieldset')!;
  const choices = document.querySelector<HTMLElement>('#rhythm-prediction-choices')!;
  const listen = document.querySelector<HTMLButtonElement>('#listen-to-swap')!;
  const fresh = document.querySelector<HTMLButtonElement>('#reset-rhythm-attempt')!;
  const comparison = document.querySelector<HTMLElement>('#rhythm-comparison')!;
  const beatList = new Intl.ListFormat(language);
  lesson.lang = language;
  heading.textContent = copy.heading;
  document.querySelector('#rhythm-instruction')!.textContent = copy.instruction;
  play.textContent = copy.play;
  stop.textContent = copy.stop;
  document.querySelector('#rhythm-prediction-instruction')!.textContent = copy.prediction;
  fresh.textContent = copy.fresh;

  const guesses = rhythmMeasure.map((_, index) => {
    const label = document.createElement('label');
    label.className = 'loom-choice';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    label.append(checkbox, ` ${copy.predictionBeat(index + 1)}`);
    choices.append(label);
    return checkbox;
  });

  let measure: RhythmMeasure = rhythmMeasure;
  let selected: number | undefined;
  const controls = rhythmMeasure.map((_, index) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'staff-note rhythm-beat';
    control.dataset.beat = String(index + 1);
    control.addEventListener('click', () => selectBeat(index));
    staff.append(control);
    return control;
  });

  function labelBeats() {
    const symbols = measure.map(pitch => pitch ? copy.quarterNote : copy.quarterRest);
    staffArt.setAttribute('aria-label', copy.measure(symbols));
    controls.forEach((control, index) => {
      const pressed = index === selected;
      control.toggleAttribute('data-rest', !measure[index]);
      control.setAttribute('aria-label', copy.beat(index + 1, symbols[index], pressed));
      control.setAttribute('aria-pressed', String(pressed));
    });
  }

  function drawMeasure() {
    drawRhythmMeasure(staffArt, measure).forEach(({ x, y }, index) => {
      controls[index].style.left = `${x}px`;
      controls[index].style.top = `${y}px`;
    });
    labelBeats();
    pattern.textContent = rhythmPattern(measure);
  }

  function selectBeat(index: number) {
    if (selected === index) {
      selected = undefined;
    } else if (selected !== undefined && Boolean(measure[selected]) !== Boolean(measure[index])) {
      stopMeasure();
      const next = [...measure];
      [next[selected], next[index]] = [next[index], next[selected]];
      measure = next;
      selected = undefined;
      resetPrediction();
      fresh.before(stop);
      prediction.hidden = false;
      preview.hidden = true;
      drawMeasure();
      return;
    } else {
      selected = index;
    }
    labelBeats();
  }

  let active = -1;
  function highlight(index: number) {
    if (active === index) return;
    controls[active]?.removeAttribute('data-active');
    active = index;
    controls[index]?.setAttribute('data-active', '');
  }

  function stopMeasure() {
    stopSound();
    highlight(-1);
    pitchChange.clearPlayback();
  }

  function resetPrediction() {
    status.textContent = '';
    comparison.textContent = '';
    prediction.reset();
    fieldset.disabled = false;
    listen.textContent = copy.listen;
  }

  function restoreStartingMeasure() {
    measure = rhythmMeasure;
    selected = undefined;
    resetPrediction();
    preview.append(stop);
    prediction.hidden = true;
    preview.hidden = false;
    drawMeasure();
  }

  const resetPractice = setupRhythmPractice(copy.practice, stopMeasure);
  const pitchChange = setupPitchChange(copy, language, () => highlight(-1));
  function open() {
    lesson.hidden = false;
    resetPractice();
    restoreStartingMeasure();
    pitchChange.reset();
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
    document.title = `${copy.heading} · ${productName}`;
  }
  function playMeasure(onComplete?: () => void) {
    pitchChange.clearPlayback();
    status.textContent = '';
    highlight(-1);
    void playRhythmMeasure(highlight, measure, onComplete).catch(error => {
      stopMeasure();
      console.error('Audio playback failed', error);
      status.textContent = copy.audioError;
    });
  }
  play.addEventListener('click', () => playMeasure());
  prediction.addEventListener('submit', event => {
    event.preventDefault();
    comparison.textContent = '';
    fieldset.disabled = true;
    listen.textContent = copy.replay;
    const chosen = guesses.flatMap((guess, index) => guess.checked ? [String(index + 1)] : []);
    const actual = measure.flatMap((pitch, index) => pitch ? [String(index + 1)] : []);
    playMeasure(() => {
      comparison.textContent = copy.compare(beatList.format(chosen) || copy.noBeats, beatList.format(actual));
    });
  });
  stop.addEventListener('click', stopMeasure);
  fresh.addEventListener('click', () => {
    stopMeasure();
    restoreStartingMeasure();
    play.focus();
  });
  function close() {
    stopMeasure();
    lesson.hidden = true;
  }

  return { open, close };
}
