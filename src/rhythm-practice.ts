import type { en } from './locales/en';
import { middleC } from './rhythm';
import { drawQuestion } from './staff';

export function setupRhythmPractice(copy: typeof en.rhythm.practice, stopMeasure: () => void) {
  const demonstration = document.querySelector<HTMLElement>('#rhythm-demonstration')!;
  const practice = document.querySelector<HTMLElement>('#rhythm-practice')!;
  const start = document.querySelector<HTMLButtonElement>('#start-rhythm-practice')!;
  const staff = document.querySelector<HTMLDivElement>('#rhythm-question-staff')!;
  const note = document.querySelector<HTMLButtonElement>('#answer-quarter-note')!;
  const rest = document.querySelector<HTMLButtonElement>('#answer-quarter-rest')!;
  const feedback = document.querySelector<HTMLElement>('#rhythm-feedback')!;
  const next = document.querySelector<HTMLButtonElement>('#next-rhythm-symbol')!;
  const back = document.querySelector<HTMLButtonElement>('#return-to-measure')!;
  const prompts = [
    { pitch: middleC, choice: note, copy: copy.note },
    { pitch: undefined, choice: rest, copy: copy.rest },
  ];

  document.querySelector('#rhythm-practice-heading')!.textContent = copy.heading;
  start.textContent = copy.start;
  back.textContent = copy.back;

  let index = 0;
  let answered = false;
  function showPrompt() {
    const prompt = prompts[index];
    drawQuestion(staff, prompt.pitch);
    staff.setAttribute('aria-label', prompt.copy.description);
    for (const { choice } of prompts) choice.removeAttribute('aria-disabled');
    answered = false;
    feedback.textContent = '';
    staff.focus();
    next.hidden = true;
  }

  for (const { choice, copy: choiceCopy } of prompts) {
    choice.textContent = choiceCopy.label;
    choice.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      for (const { choice } of prompts) choice.setAttribute('aria-disabled', 'true');
      const prompt = prompts[index];
      const result = choice === prompt.choice ? copy.correct : copy.incorrect;
      feedback.textContent = `${result} ${prompt.copy.solution}`;
      next.textContent = index === prompts.length - 1 ? copy.repeat : copy.next;
      next.hidden = false;
    });
  }

  start.addEventListener('click', () => {
    stopMeasure();
    index = 0;
    practice.hidden = false;
    showPrompt();
    demonstration.hidden = true;
  });
  next.addEventListener('click', () => {
    if (!answered) return;
    index = (index + 1) % prompts.length;
    showPrompt();
  });
  back.addEventListener('click', () => {
    demonstration.hidden = false;
    start.focus();
    practice.hidden = true;
  });

  return () => {
    demonstration.hidden = false;
    practice.hidden = true;
  };
}
