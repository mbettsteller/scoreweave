import { de } from './locales/de';
import { en } from './locales/en';
import { languageFor, pitchLetter } from './naming';
import { drawDemoStaff, observeStaffWidth, revealStaffNote } from './staff';
import { demoMeasures, demoMelody, writtenDemoPitch } from './instrument-demo-score';
import { createInstrumentDemoAudio, type DemoInstrument } from './instrument-demo-audio';
import { createInstrumentIllustration } from './instrument-demo-illustration';
import { setupVoiceKeeper } from './voice-keeper';
import { MicrophoneUnavailableError, recordVoiceSound } from './voice-recording';
import { editVoiceSound, type VoiceSound, type VoiceSoundEdit } from './voice-sound';
import { createVoiceEffectPicker } from './voice-effect-picker';
import { createVoiceTrim } from './voice-trim';
import { productName } from './product';

// Beats 2, 3 and 4 of measure three, measured from the start of the melody.
const readingBeats = [9, 10, 11];
const readingNotes = readingBeats.map(beat => demoMelody.findIndex(note => note.beat === beat));
const answerSteps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

type VoicePanel =
  | { kind: 'closed' }
  | { kind: 'recording'; attempt: AbortController }
  | { kind: 'draft'; sound: VoiceSound }
  | { kind: 'editing'; sound: VoiceSound; save: (sound: VoiceSound, change: VoiceSoundEdit) => void };

export function setupInstrumentDemo() {
  const language = languageFor(navigator.language);
  const { instrumentDemo: copy, readingDetour, voiceSound, voiceKeeper: keeperCopy, answer } = language === 'de' ? de : en;
  const demo = document.querySelector<HTMLElement>('#instrument-demo')!;
  const heading = document.querySelector<HTMLElement>('#demo-heading')!;
  const play = document.querySelector<HTMLButtonElement>('#demo-play')!;
  const stopButton = document.querySelector<HTMLButtonElement>('#demo-stop')!;
  const staff = document.querySelector<HTMLDivElement>('#demo-staff')!;
  const staffArt = document.querySelector<HTMLDivElement>('#demo-staff-art')!;
  const scoreScroll = document.querySelector<HTMLElement>('.demo-score-scroll')!;
  const status = document.querySelector<HTMLElement>('#demo-audio-status')!;
  const playbackControls = document.querySelector<HTMLElement>('#demo-playback-controls')!;
  const chooseVoice = document.querySelector<HTMLButtonElement>('#demo-voice')!;
  const newRecording = document.querySelector<HTMLButtonElement>('#demo-voice-new')!;
  const voiceRecording = document.querySelector<HTMLElement>('#demo-voice-recording')!;
  const voiceStatus = document.querySelector<HTMLElement>('#demo-voice-status')!;
  const voiceActions = document.querySelector<HTMLElement>('#demo-voice-actions')!;
  const recordAgain = document.querySelector<HTMLButtonElement>('#demo-voice-again')!;
  const useVoice = document.querySelector<HTMLButtonElement>('#demo-voice-use')!;
  const microphoneStatus = document.querySelector<HTMLElement>('#demo-microphone-status')!;
  const retryMicrophone = document.querySelector<HTMLButtonElement>('#demo-voice-retry')!;
  const keepVoice = document.querySelector<HTMLButtonElement>('#demo-voice-keep')!;
  const activityControls = document.querySelector<HTMLElement>('#demo-activity-controls')!;
  const read = document.querySelector<HTMLButtonElement>('#demo-open-reading')!;
  const readingControls = document.querySelector<HTMLElement>('#reading-controls')!;
  const answers = document.querySelector<HTMLElement>('#reading-answers')!;
  const noteName = document.querySelector<HTMLElement>('#reading-note-name')!;
  const ghostName = document.querySelector<HTMLElement>('#reading-ghost-name')!;
  const completion = document.querySelector<HTMLElement>('#reading-completion')!;
  const completeBack = document.querySelector<HTMLButtonElement>('#reading-complete-back')!;
  const back = document.querySelector<HTMLButtonElement>('#reading-back')!;

  demo.lang = language;
  play.textContent = copy.play;
  stopButton.textContent = copy.stop;
  chooseVoice.textContent = voiceSound.instrument;
  newRecording.textContent = voiceSound.newRecording;
  document.querySelector('#demo-voice-privacy')!.textContent = voiceSound.privacy;
  recordAgain.textContent = voiceSound.again;
  useVoice.textContent = voiceSound.use;
  retryMicrophone.textContent = voiceSound.retry;
  read.textContent = readingDetour.heading;
  answers.setAttribute('aria-label', answer);
  completeBack.textContent = readingDetour.backToMusic;
  back.textContent = readingDetour.back;
  staff.setAttribute('aria-label', copy.staff);
  document.querySelector('#demo-instrument-label')!.textContent = copy.instrument;
  const illustration = createInstrumentIllustration(
    document.querySelector('#demo-instrument-art')!, { ...copy, voice: voiceSound.instrument },
    pitch => {
      const letter = pitchLetter(writtenDemoPitch(pitch), language);
      return { letter, name: voiceSound.playKey(letter) };
    },
    pitch => {
      status.textContent = '';
      void audio.playVoiceKey(pitch).catch(error => {
        console.error('Voice key playback failed', error);
        status.textContent = copy.audioError;
      });
    },
  );
  const instruments = ['piano', 'marimba'] as const;
  let currentVoice: VoiceSound | undefined;
  let voicePanel: VoicePanel = { kind: 'closed' };
  let selection: DemoInstrument = 'piano';
  let markers: HTMLSpanElement[] = [];
  let drawGhost: ReturnType<typeof drawDemoStaff>['drawGhost'];
  let active = -1;
  let displayed: DemoInstrument = selection;
  function showActive(index = -1, instrument = selection) {
    if (active === index && displayed === instrument) return;
    displayed = instrument;
    illustration.show(instrument, demoMelody[index]?.pitch);
    markers[active]?.removeAttribute('data-active');
    active = index;
    const marker = markers[active];
    if (!marker) return;
    marker.setAttribute('data-active', '');
    revealStaffNote(scoreScroll, marker);
  }

  const audio = createInstrumentDemoAudio(
    event => showActive(event?.index, event?.instrument), illustration.followKeys,
  );
  const trim = createVoiceTrim(
    document.querySelector('#demo-voice-trim')!, language, voiceSound,
    (sound, boundary) => changeVoiceDraft(sound, { boundary, frame: sound[boundary] }),
    sound => void audio.previewVoice(sound).catch(reportPlaybackError),
  );
  const effects = createVoiceEffectPicker(document.querySelector('#demo-voice-effects')!, voiceSound, effect => {
    if (voicePanel.kind !== 'draft' && voicePanel.kind !== 'editing') return;
    const sound = editVoiceSound(voicePanel.sound, { effect });
    if (sound !== voicePanel.sound) {
      trim.show(sound);
      effects.show(sound.effect);
      changeVoiceDraft(sound, { effect });
    }
    void audio.previewVoice(sound).catch(reportPlaybackError);
  });

  function changeVoiceDraft(sound: VoiceSound, change: VoiceSoundEdit) {
    if (voicePanel.kind !== 'draft' && voicePanel.kind !== 'editing') return;
    voicePanel.sound = sound;
    if (voicePanel.kind !== 'editing') return;
    voicePanel.save(sound, change);
    currentVoice = sound;
    audio.select(selection, currentVoice);
  }

  const radios = instruments.map(instrument => {
    const radio = document.querySelector<HTMLInputElement>(`#demo-${instrument}`)!;
    radio.nextElementSibling!.textContent = copy[instrument];
    radio.addEventListener('change', () => {
      if (voicePanel.kind !== 'closed') {
        const wasEditing = voicePanel.kind === 'editing';
        closeVoicePanel();
        if (!wasEditing) audio.stop();
      }
      selectInstrument(instrument);
    });
    return { instrument, radio };
  });

  function selectInstrument(instrument: DemoInstrument) {
    selection = instrument;
    for (const entry of radios) entry.radio.checked = entry.instrument === instrument;
    chooseVoice.setAttribute('aria-pressed', String(instrument === 'voice'));
    newRecording.hidden = !currentVoice;
    refreshVoiceKeys();
    audio.select(instrument, currentVoice);
    if (active === -1) showActive();
  }

  function refreshVoiceKeys() {
    illustration.enableKeys(selection === 'voice' && !playbackControls.hidden &&
      (voicePanel.kind === 'closed' || voicePanel.kind === 'editing'));
  }

  function showVoicePanel(panel: VoicePanel) {
    voicePanel = panel;
    keeper.showEditor(panel.kind === 'editing');
    voiceRecording.hidden = panel.kind === 'closed';
    voiceActions.hidden = panel.kind === 'closed' || panel.kind === 'recording';
    recordAgain.hidden = useVoice.hidden = panel.kind === 'editing';
    voiceStatus.textContent = panel.kind === 'recording' ? voiceSound.opening : '';
    if ('sound' in panel) {
      trim.show(panel.sound);
      effects.show(panel.sound.effect);
    } else {
      trim.clear();
    }
    refreshVoiceKeys();
  }

  function closeVoicePanel() {
    if (voicePanel.kind === 'recording') voicePanel.attempt.abort();
    showVoicePanel({ kind: 'closed' });
  }

  async function record() {
    if (voicePanel.kind === 'recording') return;
    audio.stop();
    status.textContent = '';
    microphoneStatus.textContent = '';
    retryMicrophone.hidden = true;
    const attempt = new AbortController();
    showVoicePanel({ kind: 'recording', attempt });
    // The panel sits below the controls, off the bottom of a tall phone screen.
    voiceRecording.scrollIntoView({ block: 'nearest' });
    let countdown: number | undefined;
    try {
      const sound = await recordVoiceSound(attempt.signal, () => {
        voiceStatus.textContent = voiceSound.recording(2);
        countdown = window.setTimeout(() => {
          if (voicePanel.kind === 'recording' && voicePanel.attempt === attempt) {
            voiceStatus.textContent = voiceSound.recording(1);
          }
        }, 1000);
      });
      if (attempt.signal.aborted) return;
      showVoicePanel({ kind: 'draft', sound });
      // The trim bar and effects push Use it below the fold on a phone.
      useVoice.scrollIntoView({ block: 'nearest' });
      void audio.previewVoice(sound).catch(reportPlaybackError);
    } catch (error) {
      if (attempt.signal.aborted) return;
      closeVoicePanel();
      if (error instanceof MicrophoneUnavailableError) {
        microphoneStatus.textContent = error.problem === 'other'
          ? voiceSound.microphoneUnavailable : voiceSound.microphoneProblems[error.problem];
        retryMicrophone.hidden = error.problem === 'unsupported';
        (retryMicrophone.hidden ? microphoneStatus : retryMicrophone).scrollIntoView({ block: 'nearest' });
      } else {
        reportPlaybackError(error);
      }
    } finally {
      window.clearTimeout(countdown);
    }
  }

  const keeper = setupVoiceKeeper(document.querySelector('#demo-voice-keeper')!, keeperCopy, {
    select(sound) {
      closeVoicePanel();
      currentVoice = sound;
      selectInstrument('voice');
      void audio.previewVoice(sound).catch(reportPlaybackError);
    },
    toggleEditor(sound, save) {
      if (voicePanel.kind === 'editing') {
        closeVoicePanel();
      } else {
        if (voicePanel.kind === 'recording') voicePanel.attempt.abort();
        showVoicePanel({ kind: 'editing', sound, save });
      }
    },
    deleted() {
      closeVoicePanel();
      currentVoice = undefined;
      selectInstrument(selection === 'voice' ? 'piano' : selection);
      chooseVoice.focus();
    },
  });

  chooseVoice.addEventListener('click', () => {
    if (currentVoice) selectInstrument('voice');
    else void record();
  });
  newRecording.addEventListener('click', () => void record());
  recordAgain.addEventListener('click', () => void record());
  retryMicrophone.addEventListener('click', () => {
    chooseVoice.focus();
    void record();
  });
  // Keeping the voice is the next step once it is in use, and it sits below the fold of a phone.
  let revealKeepOnOpen = false;
  function revealKeep() {
    if (demo.hidden) revealKeepOnOpen = true;
    else keepVoice.scrollIntoView({ block: 'nearest' });
  }

  function adoptVoice(sound: VoiceSound) {
    currentVoice = sound;
    keeper.setCurrent(sound);
    selectInstrument('voice');
  }

  function useVoiceSound(sound: VoiceSound) {
    adoptVoice(sound);
    revealKeep();
  }

  useVoice.addEventListener('click', () => {
    if (voicePanel.kind !== 'draft') return;
    adoptVoice(voicePanel.sound);
    chooseVoice.focus();
    playDemo();
    revealKeep();
  });
  window.addEventListener('pagehide', closeVoicePanel);
  window.addEventListener('pagehide', audio.stop);

  function open(focus = true) {
    status.textContent = '';
    demo.classList.add('backstage-activity');
    demo.hidden = false;
    heading.textContent = copy.heading;
    layoutScore();
    if (focus) heading.focus();
    document.title = `${copy.heading} · ${productName}`;
    if (revealKeepOnOpen) {
      revealKeepOnOpen = false;
      keepVoice.scrollIntoView({ block: 'nearest' });
    }
  }

  function reportPlaybackError(error: unknown) {
    audio.stop();
    console.error('Audio playback failed', error);
    status.textContent = copy.audioError;
  }

  function playDemo() {
    if (voicePanel.kind !== 'editing') closeVoicePanel();
    status.textContent = '';
    void audio.play().catch(reportPlaybackError);
  }
  play.addEventListener('click', playDemo);
  stopButton.addEventListener('click', () => {
    if (voicePanel.kind !== 'editing') closeVoicePanel();
    audio.stop();
  });

  let question = 0;
  let advance: number | undefined;
  let confirmingAnswer = false;
  let ghost: { step: string; element: SVGGElement } | undefined;
  let positions: ReturnType<typeof drawDemoStaff>['positions'];

  const layoutScore = observeStaffWidth(scoreScroll, width => {
    ({ positions, drawGhost } = drawDemoStaff(staffArt, demoMeasures, width));
    if (markers.length === 0) {
      markers = positions.map((_, index) => {
        const marker = document.createElement('span');
        marker.className = 'demo-note';
        marker.dataset.note = String(index + 1);
        marker.setAttribute('aria-hidden', 'true');
        staff.append(marker);
        return marker;
      });
    }
    positions.forEach(({ x, y }, index) => {
      markers[index].style.left = `${x}px`;
      markers[index].style.top = `${y}px`;
    });
    const index = readingNotes[question];
    if (ghost) showGhost(index, ghost.step);
    if (noteName.textContent) positionName(noteName, positions[index].x, positions[index].labelY);
  });

  function positionName(label: HTMLElement, x: number, y: number) {
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
  }

  function showGhost(index: number, step: string) {
    const { element, x, labelY } = drawGhost(index, step);
    ghost = { step, element };
    positionName(ghostName, x, labelY);
  }

  function clearGhost() {
    ghost?.element.remove();
    ghost = undefined;
    ghostName.textContent = '';
  }

  function showQuestion() {
    const marker = markers[readingNotes[question]];
    marker.setAttribute('data-asked', '');
    revealStaffNote(scoreScroll, marker);
  }

  function clearQuestion() {
    markers[readingNotes[question]]?.removeAttribute('data-asked');
    noteName.textContent = '';
    clearGhost();
  }

  function enableAnswers() {
    for (const answerButton of answerButtons) answerButton.removeAttribute('aria-disabled');
  }

  const answerButtons = answerSteps.map(step => {
    const button = document.createElement('button');
    const letter = pitchLetter({ step }, language);
    button.type = 'button';
    button.className = 'loom-choice';
    button.textContent = letter;
    button.addEventListener('click', () => {
      const index = readingNotes[question];
      if (confirmingAnswer || index === undefined) return;
      status.textContent = '';
      clearGhost();
      if (writtenDemoPitch(demoMelody[index].pitch).step !== step) {
        showGhost(index, step);
        ghostName.textContent = letter;
        return;
      }

      const marker = markers[index];
      positionName(noteName, positions[index].x, positions[index].labelY);
      noteName.textContent = letter;
      revealStaffNote(scoreScroll, marker);
      for (const answerButton of answerButtons) answerButton.setAttribute('aria-disabled', 'true');
      confirmingAnswer = true;
      const answeredAt = performance.now();
      function advanceAfterFeedback() {
        advance = window.setTimeout(() => {
          advance = undefined;
          confirmingAnswer = false;
          clearQuestion();
          question++;
          if (question < readingNotes.length) {
            showQuestion();
            enableAnswers();
          } else {
            completion.textContent = readingDetour.completion;
            completeBack.hidden = false;
            if (answers.contains(document.activeElement)) completeBack.focus();
            answers.hidden = true;
          }
        }, Math.max(0, answeredAt + 1000 - performance.now()));
      }

      void audio.playNote(index, advanceAfterFeedback).catch(error => {
        reportPlaybackError(error);
        confirmingAnswer = false;
        noteName.textContent = '';
        enableAnswers();
      });
    });
    answers.append(button);
    return button;
  });

  read.addEventListener('click', () => {
    closeVoicePanel();
    audio.stop();
    status.textContent = '';
    playbackControls.hidden = activityControls.hidden = true;
    demo.classList.remove('backstage-activity');
    illustration.enableKeys(false);
    readingControls.hidden = false;
    answers.hidden = false;
    completion.textContent = '';
    completeBack.hidden = true;
    enableAnswers();
    question = 0;
    heading.textContent = readingDetour.heading;
    document.title = `${readingDetour.heading} · ${productName}`;
    heading.focus();
    layoutScore();
    showQuestion();
  });

  function resetFeedback() {
    window.clearTimeout(advance);
    advance = undefined;
    confirmingAnswer = false;
    clearQuestion();
  }

  function backToMusic() {
    resetFeedback();
    readingControls.hidden = true;
    playbackControls.hidden = activityControls.hidden = false;
    open();
    playDemo();
  }

  back.addEventListener('click', backToMusic);
  completeBack.addEventListener('click', backToMusic);
  function close() {
    closeVoicePanel();
    audio.stop();
    resetFeedback();
    demo.hidden = true;
  }

  return { open, close, useVoiceSound, revealKeep, voiceSound: () => currentVoice };
}
