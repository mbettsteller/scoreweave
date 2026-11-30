import { phrase } from './phrase';
import { languageFor, pitchName } from './naming';
import { drawQuestion } from './staff';
import { en } from './locales/en';
import { de } from './locales/de';

export function setupPractice(stopPlayback: () => void) {
  const language = languageFor(navigator.language);
  const copy = language === 'de' ? de : en;
  const lesson = document.querySelector<HTMLElement>('#lesson')!;
  const practice = document.querySelector<HTMLElement>('#practice')!;
  const start = document.querySelector<HTMLButtonElement>('#start-practice')!;
  const staff = document.querySelector<HTMLDivElement>('#question-staff')!;
  const answer = document.querySelector<HTMLSelectElement>('#answer')!;
  const submit = document.querySelector<HTMLButtonElement>('#submit-answer')!;
  const next = document.querySelector<HTMLButtonElement>('#next-note')!;
  const back = document.querySelector<HTMLButtonElement>('#return-to-lesson')!;
  const score = document.querySelector<HTMLElement>('#practice-score')!;
  const feedback = document.querySelector<HTMLElement>('#feedback')!;
  practice.lang = start.lang = language;
  start.textContent = copy.start;
  document.querySelector('#practice-heading')!.textContent = copy.prompt;
  document.querySelector('#answer-label')!.textContent = copy.answer;
  submit.textContent = copy.submit;
  next.textContent = copy.next;
  back.textContent = copy.back;

  const placeholder = new Option(copy.choose, '');
  // A disabled placeholder keeps the answer reset from announcing a selection.
  placeholder.disabled = true;
  answer.add(placeholder);
  for (const pitch of phrase) answer.add(new Option(pitchName(pitch, language), pitch.name));
  answer.add(new Option(pitchName({ step: 'B', octave: 4, accidental: 'flat' }, language), 'Bb4'));

  let index = 0;
  let attempts = 0;
  let correct = 0;
  function newRound() {
    index = Math.floor(Math.random() * phrase.length);
    drawQuestion(staff, phrase[index]);
    staff.setAttribute('aria-label', copy.staff(copy.positions[index]));
    staff.focus();
    answer.value = '';
    answer.disabled = false;
    submit.removeAttribute('aria-disabled');
    feedback.textContent = '';
    score.textContent = copy.score(correct, attempts);
  }
  const pendingHides = new Set<() => void>();
  let cancelViewHide: (() => void) | undefined;
  function hideAfterFocus(hide: () => void) {
    function cancel() {
      cancelAnimationFrame(frame);
      pendingHides.delete(finish);
    }
    function finish() {
      cancel();
      hide();
    }
    // Give the browser a render to publish focus before removing its previous source.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(finish);
    });
    pendingHides.add(finish);
    return cancel;
  }
  document.addEventListener('keydown', event => {
    if (event.isTrusted && event.key === 'Tab') {
      for (const finish of pendingHides) finish();
    }
  }, { capture: true });
  start.addEventListener('click', () => {
    cancelViewHide?.();
    stopPlayback();
    next.hidden = true;
    practice.hidden = false;
    newRound();
    cancelViewHide = hideAfterFocus(() => { lesson.hidden = true; });
  });
  document.querySelector('#answer-form')!.addEventListener('submit', event => {
    event.preventDefault();
    if (answer.disabled || !answer.value) return;
    const pitch = phrase[index];
    const matched = answer.value === pitch.name;
    attempts++;
    if (matched) correct++;
    answer.disabled = true;
    submit.setAttribute('aria-disabled', 'true');
    score.textContent = '';
    feedback.textContent = [matched ? copy.correct : copy.incorrect,
      copy.solution(pitchName(pitch, language)), copy.score(correct, attempts)].join(' ');
    next.hidden = false;
  });
  next.addEventListener('click', () => {
    if (!answer.disabled) return;
    newRound();
    hideAfterFocus(() => {
      if (!answer.disabled) next.hidden = true;
    });
  });
  back.addEventListener('click', () => {
    cancelViewHide?.();
    lesson.hidden = false;
    start.focus();
    cancelViewHide = hideAfterFocus(() => { practice.hidden = true; });
  });
}
