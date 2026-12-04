import type { en } from './locales/en';
import { pitchName } from './naming';
import { beatsPerMeasure } from './phrase';
import type { RhythmPitch } from './rhythm';
import { drawTuneMeasure } from './staff';
import { portableStrudelCode } from './staff-band/portable-code';
import { setupStaffPitchControls } from './staff-pitch-controls';
import { freshTune, tuneMeasures, type Tune, type TuneBeat } from './tune';
import { createTuneAudition } from './tune-audition';
import { createTuneAudio, type TuneOutput } from './tune-audio';
import { tuneCode } from './tune-code';
import type { ParsedTune } from './tune-code-parse';
import { setupTuneDrums } from './tune-drums';
import { downloadTune } from './tune-export';
import { setupTuneInstrumentPicker } from './tune-instrument-picker';
import { setupTuneKeeper } from './tune-keeper';
import { createTuneStaffBand } from './tune-staff-band';
import type { VoiceSound } from './voice-sound';
import { productName } from './product';

type EditKind = 'pitch' | 'switch';
type Comparison = 'before' | 'after';

export function setupTuneView(
  copy: typeof en, language: string, backToDemo: () => void, sessionVoice: () => VoiceSound | undefined,
  openInCode: (lines: string) => void,
) {
  const section = document.querySelector<HTMLElement>('#tune')!;
  section.lang = language;
  const heading = section.querySelector<HTMLElement>('#tune-heading')!;
  const editor = section.querySelector<HTMLElement>('#tune-editor')!;
  const staff = editor.querySelector<HTMLElement>('#tune-staff')!;
  const up = section.querySelector<HTMLButtonElement>('#tune-up')!;
  const down = section.querySelector<HTMLButtonElement>('#tune-down')!;
  const noteStatus = section.querySelector<HTMLElement>('#tune-note-status')!;
  const audioStatus = section.querySelector<HTMLElement>('#tune-audio-status')!;
  const play = section.querySelector<HTMLButtonElement>('#tune-play')!;
  const stop = section.querySelector<HTMLButtonElement>('#tune-stop')!;
  const before = section.querySelector<HTMLButtonElement>('#tune-before')!;
  const after = section.querySelector<HTMLButtonElement>('#tune-after')!;
  const code = section.querySelector<HTMLElement>('#tune-code code')!;
  const copyCode = section.querySelector<HTMLButtonElement>('#tune-copy-code')!;
  const openCode = section.querySelector<HTMLButtonElement>('#tune-open-code')!;
  const copyStatus = section.querySelector<HTMLElement>('#tune-copy-status')!;
  const bandContainer = section.querySelector<HTMLElement>('#tune-staff-bands')!;
  const exportSound = section.querySelector<HTMLButtonElement>('#tune-export')!;
  const back = section.querySelector<HTMLButtonElement>('#tune-back')!;
  const labels = copy.tune;
  heading.textContent = labels.heading;
  staff.setAttribute('aria-label', labels.staff);
  up.setAttribute('aria-label', copy.rhythm.pitchChange.up);
  down.setAttribute('aria-label', copy.rhythm.pitchChange.down);
  play.textContent = copy.instrumentDemo.play;
  stop.textContent = copy.instrumentDemo.stop;
  before.textContent = labels.before;
  after.textContent = labels.after;
  back.textContent = copy.instrumentDemo.back;
  exportSound.textContent = copy.drumLoop.exportSound;
  section.querySelector('#tune-code-heading')!.textContent = labels.code;
  copyCode.textContent = labels.copyCode;
  openCode.textContent = labels.openInCode;

  let tune = freshTune();
  let selected: number | undefined;
  let output: TuneOutput | undefined;
  let active: number | undefined;
  let lastEdit: { before: Tune; beat: number } | undefined;
  let pitchEditOpen = false;
  let comparison: Comparison | undefined;
  const keeper = setupTuneKeeper(section, labels, copy.voiceKeeper, language, () => tune, score => {
    tune = score;
    selected = undefined;
    clearEditHistory();
    drawTune();
    playTune();
  });
  const changed = document.createElement('span');
  changed.className = 'tune-changed';
  changed.setAttribute('role', 'img');
  changed.hidden = true;
  const measures = tuneMeasures(tune).map(() => {
    const measure = document.createElement('div');
    const art = document.createElement('div');
    measure.className = 'tune-measure';
    art.className = 'tune-measure-art';
    art.setAttribute('aria-hidden', 'true');
    measure.append(art);
    staff.append(measure);
    return { measure, art };
  });
  const controls = tune.map((_, beat) => {
    const marker = document.createElement('span');
    marker.className = 'tune-sounding';
    marker.dataset.beat = String(beat + 1);
    marker.setAttribute('aria-hidden', 'true');
    const note = document.createElement('button');
    note.type = 'button';
    note.className = 'staff-note';
    note.addEventListener('click', () => {
      if (selected !== beat) pitchEditOpen = false;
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
      edit(beat, { ...tune[beat], rest: !tune[beat].rest }, 'switch');
    });
    measures[Math.floor(beat / beatsPerMeasure)].measure.append(marker, note, toggle);
    return { marker, note, toggle };
  });

  function updateSelection() {
    controls.forEach(({ note }, beat) => note.setAttribute('aria-pressed', String(!comparison && beat === selected)));
    noteStatus.textContent = comparison || selected === undefined ? '' : beatLabel(tune, selected);
  }

  function beatLabel(score: Tune, index: number) {
    const { rest, pitch } = score[index];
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
    selectedPitch: () => comparison || selected === undefined ? undefined : tune[selected].pitch,
    movePitch,
  });

  const audition = createTuneAudition();
  const staffBand = createTuneStaffBand(bandContainer, {
    language,
    labels: copy.staffBand,
    measureCount: measures.length,
    audition: pitch => {
      audioStatus.textContent = '';
      void audition.play(pitch, instruments.selection()).catch(showAudioError);
    },
  });
  const audio = createTuneAudio(sample => {
    output = sample;
    updateSoundingMarker(displayedTune());
    staffBand.follow(sample?.cycle);
  });
  const drums = setupTuneDrums(section.querySelector<HTMLFieldSetElement>('#tune-drums')!, copy, buffer => {
    audioStatus.textContent = '';
    audio.setDrumMeasure(buffer);
    updateCode();
  }, showAudioError);

  const instruments = setupTuneInstrumentPicker(section, copy, sessionVoice, selection => {
    void audio.selectInstrument(selection).catch(showAudioError);
    updateCode();
  });

  function showAudioError(error: unknown) {
    console.error('Tune playback failed', error);
    audioStatus.textContent = copy.instrumentDemo.audioError;
  }

  function displayedTune() {
    return comparison === 'before' && lastEdit ? lastEdit.before : tune;
  }

  function updateCode(fromCycle?: number) {
    const generated = tuneCode(displayedTune(), instruments.selection(), drums.current());
    if (code.textContent !== generated.source) {
      copyStatus.textContent = '';
      const melody = document.createElement('span');
      melody.className = 'tune-code-melody';
      melody.textContent = generated.melody;
      code.replaceChildren(melody);

      // The remainder starts with the newline separating the Melody from the Drum Loop.
      const [, ...drumLines] = generated.source.slice(generated.melody.length).split('\n');
      for (const text of drumLines) {
        const line = document.createElement('span');
        line.className = 'tune-code-drums';
        line.textContent = text;
        code.append('\n', line);
      }
    }
    staffBand.update(generated, fromCycle);
  }

  function updateSoundingMarker(score: Tune) {
    const sounding = output?.note;
    let next: number | undefined;
    if (sounding) {
      const written = score[sounding.beat];
      if (!written.rest && written.pitch.token === sounding.pitch.token) next = sounding.beat;
    }
    if (next === active) return;
    if (active !== undefined) controls[active].marker.removeAttribute('data-active');
    active = next;
    if (active !== undefined) controls[active].marker.setAttribute('data-active', '');
  }

  function drawTune(fromCycle?: number) {
    updateCode(fromCycle);
    const score = displayedTune();
    const positions = tuneMeasures(score).flatMap((beats, index) => {
      const { measure, art } = measures[index];
      const width = Math.floor(measure.getBoundingClientRect().width);
      return drawTuneMeasure(art, beats, width, index === 0);
    });
    controls.forEach(({ marker, note, toggle }, beat) => {
      const label = beatLabel(score, beat);
      const { x, y } = positions[beat];
      marker.style.left = note.style.left = toggle.style.left = `${x}px`;
      marker.style.top = note.style.top = `${y}px`;
      note.hidden = score[beat].rest;
      note.disabled = toggle.disabled = comparison !== undefined;
      note.setAttribute('aria-label', label);
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('aria-checked', String(!score[beat].rest));
      toggle.textContent = score[beat].rest ? '–' : '♪';
    });
    updateSoundingMarker(score);
    changed.hidden = before.hidden = after.hidden = !lastEdit;
    if (lastEdit) {
      const { x, y } = positions[lastEdit.beat];
      measures[Math.floor(lastEdit.beat / beatsPerMeasure)].measure.append(changed);
      changed.style.left = `${x}px`;
      changed.style.top = `${y}px`;
      changed.setAttribute('aria-label', labels.changedBeat(beatLabel(score, lastEdit.beat)));
    }
    before.setAttribute('aria-pressed', String(comparison === 'before'));
    after.setAttribute('aria-pressed', String(comparison === 'after'));
    updateSelection();
    updatePitchControls();
  }

  function edit(beat: number, value: TuneBeat, kind: EditKind) {
    if (kind !== 'pitch' || !pitchEditOpen) {
      lastEdit = { before: tune, beat };
    }
    pitchEditOpen = kind === 'pitch';
    const next = tune.slice();
    next[beat] = value;
    tune = next;
    const fromCycle = audio.update(tune);
    void keeper.update(beat, value);
    drawTune(fromCycle);
  }

  function movePitch(pitch: RhythmPitch) {
    if (selected === undefined) return;
    const focused = document.activeElement;
    edit(selected, { ...tune[selected], pitch }, 'pitch');
    if ((focused === up && up.disabled) || (focused === down && down.disabled)) {
      controls[selected].note.focus();
    }
  }

  function endComparison() {
    if (!comparison) return;
    comparison = undefined;
    drawTune();
  }

  function clearEditHistory() {
    lastEdit = undefined;
    pitchEditOpen = false;
    comparison = undefined;
  }

  function playScore(score: Tune, once = false) {
    audition.stop();
    audioStatus.textContent = '';
    void audio.play(score, { once, onComplete: endComparison }).catch(error => {
      endComparison();
      showAudioError(error);
    });
  }

  function playTune() {
    endComparison();
    playScore(tune);
  }

  function stopTune() {
    audition.stop();
    audio.stop();
    endComparison();
  }

  function compare(version: Comparison) {
    if (!lastEdit) return;
    comparison = version;
    drawTune();
    playScore(displayedTune(), true);
  }

  document.addEventListener('copy', event => {
    if (section.hidden || !event.clipboardData) return;
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed) return;
    const includesCode = Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index))
      .some(range => range.intersectsNode(code));
    if (!includesCode) return;

    const selected = selection.toString();
    const portable = portableStrudelCode(selected);
    if (portable === selected) return;
    event.clipboardData.setData('text/plain', portable);
    event.preventDefault();
  });

  copyCode.addEventListener('click', async () => {
    copyStatus.textContent = '';
    try {
      await navigator.clipboard.writeText(portableStrudelCode(code.textContent ?? ''));
      copyStatus.textContent = labels.codeCopied;
    } catch {
      copyStatus.textContent = labels.copyCodeFailed;
    }
  });

  openCode.addEventListener('click', () => {
    const { source } = tuneCode(displayedTune(), instruments.selection(), drums.current());
    close();
    section.hidden = true;
    openInCode(source);
  });

  exportSound.addEventListener('click', async () => {
    exportSound.disabled = true;
    audioStatus.textContent = '';
    try {
      await downloadTune(displayedTune(), instruments.selection(), drums.current());
    } catch (error) {
      console.error('Tune export failed', error);
      audioStatus.textContent = copy.drumLoop.exportFailed;
    } finally {
      exportSound.disabled = false;
    }
  });

  before.addEventListener('click', () => compare('before'));
  after.addEventListener('click', () => compare('after'));
  play.addEventListener('click', () => {
    playTune();
    drums.prepareOptions();
  });
  stop.addEventListener('click', stopTune);
  function close() {
    instruments.close();
    stopTune();
    keeper.close();
    drums.reset();
    staffBand.disconnect();
  }

  back.addEventListener('click', () => {
    close();
    section.hidden = true;
    backToDemo();
  });
  window.addEventListener('pagehide', close);

  function open(parsed?: ParsedTune) {
    copyStatus.textContent = '';
    audio.setDrumMeasure();
    void drums.open();
    tune = parsed?.tune ?? freshTune();
    instruments.open(parsed?.sound);
    selected = undefined;
    clearEditHistory();
    section.hidden = false;
    document.title = `${labels.heading} · ${productName}`;
    void keeper.open();
    drawTune();
    heading.focus();
    playTune();
  }

  new ResizeObserver(() => {
    if (!section.hidden) drawTune();
  }).observe(staff);

  return { open: () => open(), openTune: (parsed: ParsedTune) => open(parsed) };
}
