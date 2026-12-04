import { createBackstageAudio, type BackstageInstrument } from './backstage-audio';
import { setupBackstageScore } from './backstage-score';
import { createHandoverBeat } from './intro/handover-beat';
import type { ContinuedPlayback } from './learning-editor/player';
import type { en } from './locales/en';
import { beatsPerMeasure } from './phrase';
import { setupTuneDrums } from './tune-drums';
import { createVoiceEffectPicker } from './voice-effect-picker';
import { MicrophoneUnavailableError, recordVoiceSound } from './voice-recording';
import { editVoiceSound, type VoiceSound } from './voice-sound';
import './backstage.css';
import { productName } from './product';

type Phase = 'idle' | 'opening' | 'recording' | 'starting' | 'playing' | 'stopped';

export function setupBackstage(locale: typeof en, language: string) {
  const { backstage: copy, voiceSound, instrumentDemo } = locale;
  const view = document.querySelector<HTMLElement>('#backstage')!;
  const heading = view.querySelector<HTMLElement>('#backstage-heading')!;
  const invitation = view.querySelector<HTMLElement>('#backstage-invitation')!;
  const score = view.querySelector<HTMLElement>('#backstage-score')!;
  const primary = view.querySelector<HTMLButtonElement>('#backstage-primary')!;
  const status = view.querySelector<HTMLElement>('#backstage-status')!;
  const effects = view.querySelector<HTMLElement>('#backstage-effects')!;
  const drumChoices = view.querySelector<HTMLFieldSetElement>('#backstage-drums')!;
  const retake = view.querySelector<HTMLButtonElement>('#backstage-retake')!;
  const keepVoice = view.querySelector<HTMLButtonElement>('#backstage-keep')!;
  const marimba = view.querySelector<HTMLButtonElement>('#backstage-marimba')!;
  const beats = Array.from(view.querySelectorAll('.backstage-beats i'));
  const stopIntro = document.createElement('button');
  stopIntro.type = 'button';
  stopIntro.className = 'backstage-secondary';
  stopIntro.textContent = copy.stop;
  stopIntro.hidden = true;
  primary.after(stopIntro);
  let phase: Phase = 'idle';
  let selection: BackstageInstrument | undefined;
  let lastVoice: VoiceSound | undefined;
  let operation: AbortController | undefined;
  let inheritedBeat: ReturnType<typeof createHandoverBeat> | undefined;
  let beatFrame = 0;
  let withDrums = true;
  const audio = createBackstageAudio(note => {
    staff.follow(note);
    beats.forEach((beat, index) =>
      beat.toggleAttribute('data-active', note !== undefined && note.beat % beatsPerMeasure === index),
    );
  });
  const staff = setupBackstageScore(score, locale, language, tune => audio.update(tune));

  function reportDrumError(error: unknown) {
    console.error('Backstage drums failed', error);
    if (!view.hidden) status.textContent = instrumentDemo.audioError;
  }

  function selectDrums(choice: Parameters<typeof audio.selectDrums>[0]) {
    void audio.selectDrums(choice).catch(reportDrumError);
    withDrums = choice !== undefined;
    render(phase);
  }

  const drums = setupTuneDrums(drumChoices, locale, selectDrums, reportDrumError, {
    label: copy.openingDrums,
    select: () => selectDrums('opening'),
  });

  const effectPicker = createVoiceEffectPicker(effects, {
    effect: voiceSound.effect,
    effects: { ...voiceSound.effects, none: copy.original },
  }, effect => {
    if (phase !== 'playing' || selection?.instrument !== 'voice' || selection.voice.effect === effect) return;
    lastVoice = editVoiceSound(selection.voice, { effect });
    selection = { instrument: 'voice', voice: lastVoice };
    audio.select(selection);
    effectPicker.show(effect);
  }, ['none', 'robot', 'hall', 'echo']);

  view.lang = language;
  retake.textContent = copy.retake;
  keepVoice.textContent = copy.keepVoice;
  view.querySelector('#backstage-score-heading')!.textContent = copy.score;

  function render(next: Phase) {
    phase = next;
    view.dataset.phase = phase;
    const waiting = phase === 'opening';
    const recording = phase === 'recording';
    const starting = phase === 'starting';
    const playing = phase === 'playing';
    stopIntro.hidden = !inheritedBeat || playing;
    staff.setEditable(playing || phase === 'stopped');
    drumChoices.hidden = !playing && phase !== 'stopped';
    const marimbaSelected = selection?.instrument === 'marimba';
    const melodyHeading = marimbaSelected
      ? (withDrums ? copy.marimbaOnBeat : instrumentDemo.marimba)
      : (withDrums ? copy.voiceOnBeat : copy.voiceAlone);
    const melodyInvitation = marimbaSelected ? copy.hearMarimba : copy.hearVoice;
    heading.textContent = waiting ? copy.opening : recording ? copy.recording : selection ? melodyHeading : copy.heading;
    invitation.textContent = waiting ? copy.permission : recording ? copy.sing : selection ? melodyInvitation : copy.invitation;
    primary.textContent = waiting ? voiceSound.opening : recording ? copy.capturing : starting ? copy.starting
      : playing ? copy.stop : phase === 'stopped' ? copy.replay : copy.record;
    primary.classList.toggle('loom-primary', phase === 'idle' || waiting || recording);
    primary.classList.toggle('loom-play', starting || phase === 'stopped');
    if (phase !== 'idle') primary.removeAttribute('data-entering');
    primary.setAttribute('aria-disabled', String(waiting || recording || starting));
    const voice = selection?.instrument === 'voice' ? selection.voice : undefined;
    effects.hidden = !playing || !voice;
    if (playing && voice) effectPicker.show(voice.effect);
    retake.hidden = !voice || (!playing && phase !== 'stopped');
    keepVoice.hidden = retake.hidden;
    marimba.hidden = phase !== 'idle' && !marimbaSelected;
    marimba.textContent = marimbaSelected ? copy.record : copy.playMarimba;
    marimba.setAttribute('aria-disabled', String(waiting || recording || starting));
  }

  function clearHandover() {
    inheritedBeat = undefined;
    cancelAnimationFrame(beatFrame);
    stopIntro.hidden = true;
  }

  function cancelHandover() {
    const beat = inheritedBeat;
    clearHandover();
    beat?.cancel();
  }

  function followHandover(running: ContinuedPlayback) {
    const beat = createHandoverBeat(running, reason => {
      const restoreFocus = document.activeElement === stopIntro;
      clearHandover();
      if (reason === 'expired' && phase === 'starting') {
        cancelOperation();
        selection = undefined;
        render('idle');
      }
      if (restoreFocus) primary.focus();
    });
    inheritedBeat = beat;
    function follow() {
      beat.update();
      if (inheritedBeat === beat) beatFrame = requestAnimationFrame(follow);
    }
    beatFrame = requestAnimationFrame(follow);
  }

  function cancelOperation() {
    operation?.abort();
    operation = undefined;
    audio.stop();
  }

  function beginOperation() {
    cancelOperation();
    operation = new AbortController();
    return operation.signal;
  }

  function stop() {
    inheritedBeat?.stop();
    cancelOperation();
    status.textContent = '';
    render(selection ? 'stopped' : 'idle');
  }

  async function play(next: BackstageInstrument, message = '') {
    const beat = inheritedBeat;
    const signal = beginOperation();
    selection = next;
    if (next.instrument === 'voice') lastVoice = next.voice;
    status.textContent = message;
    if (document.activeElement === marimba) primary.focus();
    render('starting');
    void drums.open();
    try {
      function started() {
        if (!signal.aborted) render('playing');
      }
      await audio.play(staff.current(), selection, beat && {
        scheduleStart: beat.scheduleHandover,
        onStart: started,
      });
      if (!beat) started();
    } catch (error) {
      if (signal.aborted) return;
      stop();
      console.error('Backstage playback failed', error);
      status.textContent = instrumentDemo.audioError;
    }
  }

  async function record() {
    cancelHandover();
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

  primary.addEventListener('animationend', () => primary.removeAttribute('data-entering'), { once: true });
  stopIntro.addEventListener('click', stop);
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

  function open(focus = true, beat?: ContinuedPlayback) {
    cancelHandover();
    if (beat) {
      cancelOperation();
      selection = undefined;
      withDrums = true;
      drums.reset();
      void audio.selectDrums('opening');
      followHandover(beat);
      void audio.prepareOpeningDrums().catch(() => {
        // Playback retries preparation if the prefetch fails.
      });
    }
    if (selection) void drums.open();
    render(selection ? 'stopped' : 'idle');
    view.hidden = false;
    document.title = `${productName} · ${copy.heading}`;
    if (focus) heading.focus();
  }

  function close() {
    cancelHandover();
    stop();
    primary.removeAttribute('data-entering');
    view.hidden = true;
  }

  return {
    open,
    close,
    focusFirstControl: () => primary.focus(),
    prepareOpeningDrums: audio.prepareOpeningDrums,
    voiceSound: () => lastVoice,
  };
}
