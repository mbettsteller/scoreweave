import type { en } from '../locales/en';
import { hasFreeTask, missions, nextMission, type Mission } from './mission-path';
import './mission-strip.css';

export function setupMissionStrip(
  page: HTMLElement,
  labels: typeof en.learningEditor.missions,
  select: (mission?: Mission) => void,
  skip: () => void,
  reset: () => void,
) {
  const strip = page.querySelector<HTMLElement>('.learning-mission-strip')!;
  const knots = strip.querySelector<HTMLElement>('.learning-mission-knots')!;
  const task = strip.querySelector<HTMLElement>('.learning-mission-task')!;
  const free = strip.querySelector<HTMLElement>('.learning-mission-free')!;
  const skipButton = strip.querySelector<HTMLButtonElement>('.learning-mission-skip')!;
  const playground = strip.querySelector<HTMLButtonElement>('.learning-mission-playground')!;
  const resume = page.querySelector<HTMLButtonElement>('.learning-mission-resume')!;
  const menu = strip.querySelector<HTMLDetailsElement>('.learning-mission-menu')!;
  const options = menu.querySelector<HTMLElement>('summary')!;
  const startOver = menu.querySelector<HTMLButtonElement>('.learning-mission-reset')!;
  const confirm = page.querySelector<HTMLDialogElement>('.learning-mission-confirm')!;
  confirm.querySelector<HTMLElement>('h2')!.textContent = labels.confirmHeading;
  confirm.querySelector<HTMLElement>('p')!.textContent = labels.confirmDetail;
  confirm.querySelector<HTMLButtonElement>('.learning-mission-cancel')!.textContent = labels.cancel;
  confirm.querySelector<HTMLButtonElement>('.learning-mission-confirm-reset')!.textContent = labels.reset;
  options.setAttribute('aria-label', labels.options);
  menu.addEventListener('toggle', () => options.setAttribute('aria-expanded', String(menu.open)));
  startOver.textContent = labels.reset;
  startOver.addEventListener('click', () => {
    menu.open = false;
    confirm.returnValue = '';
    confirm.showModal();
  });
  confirm.addEventListener('close', () => {
    if (confirm.returnValue === 'reset') reset();
    else options.focus({ preventScroll: true });
  });

  function focusActive() {
    const control = strip.hidden ? resume : knots.querySelector<HTMLButtonElement>('[aria-current="step"]');
    control?.focus({ preventScroll: true });
  }

  strip.setAttribute('aria-label', labels.label);
  skipButton.textContent = labels.skip;
  skipButton.addEventListener('click', () => {
    skip();
    if (strip.hidden) focusActive();
  });
  playground.textContent = labels.playground;
  playground.addEventListener('click', () => {
    select();
    focusActive();
  });

  const buttons = missions.map((mission, index) => {
    const knot = document.createElement('button');
    knot.type = 'button';
    knot.className = 'learning-mission-knot';
    knot.textContent = String(index + 1);
    knot.addEventListener('click', () => {
      select(mission);
      focusActive();
    });
    knots.append(knot);
    return knot;
  });
  let resumeAt: Mission;
  resume.addEventListener('click', () => {
    select(resumeAt);
    focusActive();
  });

  function render(active: Mission | undefined, done: readonly Mission[], freeTask?: Mission) {
    // The free task of the last Mission keeps the strip open after the path ends.
    const showing = !!active || freeTask !== undefined;
    strip.hidden = !showing;
    resume.hidden = showing;
    skipButton.hidden = !active;
    if (!showing) menu.open = false;
    const note = freeTask !== undefined && hasFreeTask(freeTask) ? `${labels.freeTask}: ${labels.free[freeTask]}` : '';
    free.hidden = !note;
    if (free.textContent !== note) free.textContent = note;
    const next = nextMission(done);
    resumeAt = next ?? missions[0];
    resume.textContent = next ? labels.continue : labels.review;
    const message = active ? labels.tasks[active] : '';
    if (task.textContent !== message) task.textContent = message;
    for (const [index, mission] of missions.entries()) {
      const button = buttons[index];
      const completed = done.includes(mission);
      button.setAttribute('aria-label', labels.knot(index + 1, labels.tasks[mission], completed));
      button.toggleAttribute('data-tied', completed);
      if (mission === active) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
  }

  return { render };
}
