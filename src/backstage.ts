import { backstageMeasures, createBackstageAudio } from './backstage-audio';
import { writtenDemoPitch } from './instrument-demo-score';
import type { en } from './locales/en';
import type { MelodySelection } from './melody-audio';
import { pitchLetter } from './naming';
import { drawBackstageMeasure } from './staff';
import { createVoiceEffectPicker } from './voice-effect-picker';
import { MicrophoneUnavailableError, recordVoiceSound } from './voice-recording';
import { editVoiceSound, type VoiceSound } from './voice-sound';
import './backstage.css';

type Phase = 'idle' | 'opening' | 'recording' | 'starting' | 'playing' | 'stopped';

export function setupBackstage({ backstage: copy, voiceSound, instrumentDemo, tune }: typeof en, language: string) {
  const view = document.querySelector<HTMLElement>('#backstage')!;
  const heading = view.querySelector<HTMLElement>('#backstage-heading')!;
  const invitation = view.querySelector<HTMLElement>('#backstage-invitation')!;
  const score = view.querySelector<HTMLElement>('#backstage-score')!;
  const primary = view.querySelector<HTMLButtonElement>('#backstage-primary')!;
  const status = view.querySelector<HTMLElement>('#backstage-status')!;
  const effects = view.querySelector<HTMLElement>('#backstage-effects')!;
  const retake = view.querySelector<HTMLButtonElement>('#backstage-retake')!;
  const marimba = view.querySelector<HTMLButtonElement>('#backstage-marimba')!;
  const beats = Array.from(view.querySelectorAll('.backstage-beats i'));
  let phase: Phase = 'idle';
  let selection: MelodySelection | undefined;
  let lastVoice: VoiceSound | undefined;
  let operation: AbortController | undefined;
  let active: number | undefined;
  const audio = createBackstageAudio(event => {
    if (active === event?.index) return;
    active = event?.index;
    highlight();
  });

  const effectPicker = createVoiceEffectPicker(effects, {
    effect: voiceSound.effect,
    effects: { ...voiceSound.effects, none: copy.original },
  }, effect => {
    if (phase !== 'playing' || !selection?.voice || selection.voice.effect === effect) return;
    lastVoice = editVoiceSound(selection.voice, { effect });
    selection = { instrument: 'voice', voice: lastVoice };
    audio.select(selection);
    effectPicker.show(effect);
  }, ['none', 'robot', 'hall', 'echo']);

  view.lang = language;
  retake.textContent = copy.retake;
  view.querySelector('#backstage-score-heading')!.textContent = copy.score;
  score.setAttribute('aria-description', tune.picture(backstageMeasures.map(measure => [...measure])));

  const resize = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const measure = layouts.find(({ element }) => element === target)!;
      const width = Math.floor(contentRect.width);
      if (width <= 0 || measure.width === width) continue;
      measure.width = width;
      measure.notes = drawBackstageMeasure(measure.element, measure.pitches, width).map(({ element, x }, index) => {
        element.classList.add('backstage-note');
        element.dataset.note = String(measure.first + index + 1);
        element.dataset.pitch = measure.tokens[index];
        const label = document.createElement('span');
        label.className = 'backstage-pitch';
        label.style.left = `${x}px`;
        label.textContent = pitchLetter(measure.pitches[index], language);
        measure.element.append(label);
        return { element, label };
      });
    }
    highlight();
  });
  const layouts = backstageMeasures.map((pitches, index) => {
    const element = document.createElement('div');
    element.className = 'backstage-measure';
    element.setAttribute('aria-hidden', 'true');
    score.append(element);
    resize.observe(element);
    return {
      element, tokens: pitches, pitches: pitches.map(writtenDemoPitch),
      first: index * pitches.length, width: 0, notes: [] as { element: SVGElement; label: HTMLElement }[],
    };
  });

  function highlight() {
    for (const { notes, first } of layouts) {
      notes.forEach(({ element, label }, index) => {
        element.toggleAttribute('data-active', first + index === active);
        label.toggleAttribute('data-active', first + index === active);
      });
    }
    beats.forEach((beat, index) => beat.toggleAttribute('data-active', active !== undefined && active % 4 === index));
  }

  function render(next: Phase) {
    phase = next;
    view.dataset.phase = phase;
    const waiting = phase === 'opening';
    const recording = phase === 'recording';
    const starting = phase === 'starting';
    const playing = phase === 'playing';
    const marimbaSelected = selection?.instrument === 'marimba';
    const melodyHeading = marimbaSelected ? copy.marimbaOnBeat : copy.voiceOnBeat;
    const melodyInvitation = marimbaSelected ? copy.hearMarimba : copy.hearVoice;
    heading.textContent = waiting ? copy.opening : recording ? copy.recording : selection ? melodyHeading : copy.heading;
    invitation.textContent = waiting ? copy.permission : recording ? copy.sing : selection ? melodyInvitation : copy.invitation;
    primary.textContent = waiting ? voiceSound.opening : recording ? copy.capturing : starting ? copy.starting
      : playing ? copy.stop : phase === 'stopped' ? copy.replay : copy.record;
    primary.setAttribute('aria-disabled', String(waiting || recording || starting));
    const voice = playing ? selection?.voice : undefined;
    effects.hidden = !voice;
    if (voice) effectPicker.show(voice.effect);
    retake.hidden = !selection?.voice || (!playing && phase !== 'stopped');
    marimba.hidden = phase !== 'idle' && !marimbaSelected;
    marimba.textContent = marimbaSelected ? copy.record : copy.playMarimba;
    marimba.setAttribute('aria-disabled', String(waiting || recording || starting));
  }

  function cancel() {
    operation?.abort();
    operation = undefined;
    audio.stop();
  }

  function beginOperation() {
    cancel();
    operation = new AbortController();
    return operation.signal;
  }

  function stop() {
    cancel();
    status.textContent = '';
    render(selection ? 'stopped' : 'idle');
  }

  async function play(next: MelodySelection, message = '') {
    const signal = beginOperation();
    selection = next;
    if (next.voice) lastVoice = next.voice;
    status.textContent = message;
    if (document.activeElement === marimba) primary.focus();
    render('starting');
    try {
      await audio.play(selection);
      if (!signal.aborted) render('playing');
    } catch (error) {
      if (signal.aborted) return;
      stop();
      console.error('Backstage playback failed', error);
      status.textContent = instrumentDemo.audioError;
    }
  }

  async function record() {
    const signal = beginOperation();
    status.textContent = '';
    render('opening');
    let countdown: number | undefined;
    try {
      const sound = await recordVoiceSound(signal, () => {
        render('recording');
        status.textContent = voiceSound.recording(2);
        countdown = window.setTimeout(() => {
          if (!signal.aborted) status.textContent = voiceSound.recording(1);
        }, 1000);
      });
      if (signal.aborted) return;
      void play({ instrument: 'voice', voice: sound });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof MicrophoneUnavailableError) {
        void play({ instrument: 'marimba' }, copy.microphoneFallback);
      } else {
        stop();
        console.error('Backstage recording failed', error);
        status.textContent = instrumentDemo.audioError;
      }
    } finally {
      window.clearTimeout(countdown);
    }
  }

  primary.addEventListener('click', () => {
    if (phase === 'playing') stop();
    else if (phase === 'stopped' && selection) void play(selection);
    else if (phase === 'idle') void record();
  });
  retake.addEventListener('click', () => {
    if (retake.hidden) return;
    primary.focus();
    void record();
  });
  marimba.addEventListener('click', () => {
    if (phase === 'idle') void play({ instrument: 'marimba' });
    else if (selection?.instrument === 'marimba' && (phase === 'playing' || phase === 'stopped')) void record();
  });
  window.addEventListener('pagehide', stop);

  function open(focus = true) {
    render(selection ? 'stopped' : 'idle');
    document.body.dataset.view = 'backstage';
    view.hidden = false;
    document.title = `ScoreWeave · ${copy.heading}`;
    if (focus) heading.focus();
  }

  function close() {
    stop();
    view.hidden = true;
    delete document.body.dataset.view;
  }

  return { open, close, voiceSound: () => lastVoice };
}
