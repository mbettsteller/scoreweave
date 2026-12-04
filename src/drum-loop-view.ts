import { createDrumLoopAudio } from './drum-loop-audio';
import { setupDrumKeeper } from './drum-keeper';
import {
  cycleDrumCount, cycleDrumSound, drumCodeLine, drumLoopCode, drumStepCount, fillDrumLoop, guidedDrumLoop,
  parseDrumLoop, resizeDrumLine, type DrumLine, type DrumLoop,
} from './drum-loop';
import type { KeptDrumLoop } from './drum-storage';
import { downloadBlob } from './file-download';
import { de } from './locales/de';
import { en } from './locales/en';
import { languageFor } from './naming';
import type { DemoInstrument } from './melody-audio';
import { portableStrudelCode } from './staff-band/portable-code';
import type { VoiceSound } from './voice-sound';
import { listKeptVoices } from './voice-storage';
import { pcmWav } from './wav';
import { productName } from './product';

export function setupDrumLoopView(
  returnToDemo: () => void, sessionVoice: () => VoiceSound | undefined,
  openInCode: (lines: string) => void,
) {
  const language = languageFor(navigator.language);
  const { drumLoop: copy, drumKeeper, instrumentDemo, voiceKeeper, voiceSound } = language === 'de' ? de : en;
  const view = document.querySelector<HTMLElement>('#drum-loop')!;
  const heading = document.querySelector<HTMLHeadingElement>('#drum-heading')!;
  const code = document.querySelector<HTMLElement>('#drum-code')!;
  const explanation = document.querySelector<HTMLElement>('#drum-explanation')!;
  const stepRow = document.querySelector<HTMLElement>('.drum-steps')!;
  const weave = document.querySelector<HTMLElement>('.drum-weave')!;
  const guide = document.querySelector<HTMLElement>('#drum-guide')!;
  const next = document.querySelector<HTMLButtonElement>('#drum-next')!;
  const skip = document.querySelector<HTMLButtonElement>('#drum-skip')!;
  const play = document.querySelector<HTMLButtonElement>('#drum-play')!;
  const stop = document.querySelector<HTMLButtonElement>('#drum-stop')!;
  const back = document.querySelector<HTMLButtonElement>('#drum-back')!;
  const importButton = view.querySelector<HTMLButtonElement>('#drum-import')!;
  const importFile = view.querySelector<HTMLInputElement>('#drum-import-file')!;
  const status = document.querySelector<HTMLElement>('#drum-audio-status')!;
  const exportCode = document.querySelector<HTMLButtonElement>('#drum-export-code')!;
  const openCode = document.querySelector<HTMLButtonElement>('#drum-open-code')!;
  const exportSound = document.querySelector<HTMLButtonElement>('#drum-export-sound')!;
  const exportStatus = document.querySelector<HTMLElement>('#drum-export-status')!;
  const melody = document.querySelector<HTMLInputElement>('#drum-melody')!;
  const instrumentation = document.querySelector<HTMLFieldSetElement>('#drum-instruments')!;
  const instruments = [...instrumentation.querySelectorAll<HTMLInputElement>('input')];
  const voiceLabel = instrumentation.querySelector<HTMLLabelElement>('label[hidden]')!;
  let instrument: DemoInstrument = 'piano';
  let voice: VoiceSound | undefined;
  let opening = 0;
  let importSelection = 0;
  let loop: DrumLoop = guidedDrumLoop.slice(0, 1);
  let tokens: HTMLSpanElement[][] = [];
  let audibleLoop: DrumLoop | undefined;

  view.lang = language;
  heading.textContent = copy.open;
  skip.textContent = copy.skip;
  play.textContent = instrumentDemo.play;
  stop.textContent = instrumentDemo.stop;
  back.textContent = instrumentDemo.back;
  importButton.textContent = drumKeeper.import;
  exportCode.textContent = copy.exportCode;
  openCode.textContent = copy.openInCode;
  exportSound.textContent = copy.exportSound;
  melody.nextElementSibling!.textContent = copy.melody;
  instrumentation.querySelector('legend')!.textContent = instrumentDemo.instrument;
  for (const radio of instruments) {
    const name = radio.value as DemoInstrument;
    radio.nextElementSibling!.textContent = name === 'voice' ? voiceSound.instrument : instrumentDemo[name];
    radio.addEventListener('change', () => {
      instrument = name;
      updateMelody();
    });
  }
  stepRow.setAttribute('aria-label', copy.steps);
  const steps = Array.from({ length: drumStepCount }, (_, index) => {
    const step = document.createElement('span');
    step.dataset.step = String(index + 1);
    stepRow.append(step);
    return step;
  });

  const shuttle = document.createElement('span');
  shuttle.className = 'drum-shuttle';
  shuttle.setAttribute('aria-hidden', 'true');
  stepRow.append(shuttle);

  let highlightedStep: number | undefined;
  let highlightedTokens: HTMLSpanElement[] = [];
  const audio = createDrumLoopAudio(output => {
    if (audibleLoop !== output?.loop) {
      audibleLoop = output?.loop;
      renderCode();
    }
    const step = output?.step;
    if (step !== highlightedStep) {
      if (highlightedStep !== undefined) steps[highlightedStep].removeAttribute('data-active');
      if (step !== undefined) steps[step].setAttribute('data-active', '');
      // A new measure returns the shuttle to the start without crossing the strip backward.
      shuttle.toggleAttribute('data-gliding', highlightedStep !== undefined && step === highlightedStep + 1);
      shuttle.style.left = `${((step ?? 0) + 0.5) * 100 / drumStepCount}%`;
      highlightedStep = step;
    }

    const sounding = output?.hits.map(({ line, slot }) => tokens[line][slot]) ?? [];
    for (const token of highlightedTokens) {
      if (!sounding.includes(token)) token.removeAttribute('data-active');
    }
    for (const token of sounding) {
      if (!highlightedTokens.includes(token)) token.setAttribute('data-active', '');
    }
    highlightedTokens = sounding;
  });

  function editLine(index: number, nextLine: DrumLine, control: string) {
    loop = loop.map((line, lineIndex) => lineIndex === index ? nextLine : line);
    renderCode();
    updateLoop();
    const button = code.children[index]?.querySelector<HTMLButtonElement>(`[data-control="${control}"]`);
    button?.focus({ preventScroll: true });
  }

  function visibleLoop() {
    return loop.map((line, index) => audibleLoop?.[index] ?? line);
  }

  function renderWeave(lines: DrumLoop) {
    for (const [index, line] of lines.entries()) {
      let strip = weave.children[index];
      if (!strip) {
        strip = document.createElement('div');
        strip.className = 'drum-strip';
        weave.append(strip);
      }
      for (const [slotIndex, slot] of line.slots.entries()) {
        const woven = line.on && slot.sound !== '~';
        let stitch = strip.children[slotIndex];
        if (stitch && stitch.hasAttribute('data-woven') !== woven) {
          stitch.toggleAttribute('data-weaving', woven);
        }
        if (!stitch) {
          stitch = document.createElement('span');
          stitch.className = 'drum-stitch';
          strip.append(stitch);
        }
        stitch.toggleAttribute('data-woven', woven);
      }
      while (strip.children.length > line.slots.length) strip.lastElementChild!.remove();
    }
    while (weave.children.length > lines.length) weave.lastElementChild!.remove();
  }

  function renderCode() {
    const focus = document.activeElement?.closest<HTMLButtonElement>('#drum-code button');
    const activeLine = focus?.closest<HTMLElement>('.drum-line')?.dataset.line;
    const activeControl = focus?.dataset.control;
    const content = document.createDocumentFragment();
    const visibleLines = visibleLoop();
    renderWeave(visibleLines);
    tokens = visibleLines.map((visibleLine, index) => {
      const line = loop[index];
      const visible = drumCodeLine(visibleLine);
      const editor = line === visibleLine ? visible : drumCodeLine(line);
      const pending = visible.prefix !== editor.prefix || visible.tokens.join(' ') !== editor.tokens.join(' ');
      const row = document.createElement('div');
      row.className = 'drum-line';
      row.dataset.line = String(index);
      row.classList.toggle('is-muted', !visibleLine.on);

      function control(id: string, text: string, label: string, change: () => DrumLine) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.dataset.control = id;
        button.setAttribute('aria-label', label);
        button.addEventListener('click', () => {
          if (button.getAttribute('aria-disabled') !== 'true') editLine(index, change(), id);
        });
        return button;
      }

      function editableSlot(token: string, slot: number, span: HTMLSpanElement) {
        const { sound, count } = line.slots[slot];
        const soundName = copy.sounds[sound];
        span.className = 'drum-slot';
        span.append(
          control(`sound-${slot}`, sound, copy.changeSound(index + 1, slot + 1, soundName),
            () => cycleDrumSound(line, slot)),
          control(`count-${slot}`, token.slice(sound.length),
            copy.changeCount(index + 1, slot + 1, soundName, count ?? 1),
            () => cycleDrumCount(line, slot)),
        );
      }

      const element = document.createElement('code');
      element.append(visible.prefix);
      const slots = visible.tokens.map((token, slot) => {
        const span = document.createElement('span');
        if (guide.hidden && !pending) editableSlot(token, slot, span);
        else span.textContent = token;
        if (slot > 0) element.append(' ');
        element.append(span);
        return span;
      });
      element.append(visible.suffix);
      row.append(element);
      if (guide.hidden) {
        if (pending) {
          const queued = document.createElement('span');
          queued.className = 'drum-pending';
          queued.append(copy.nextMeasure);
          editor.tokens.forEach((token, slot) => {
            const span = document.createElement('span');
            editableSlot(token, slot, span);
            queued.append(span);
          });
          row.append(queued);
        }
        const controls = document.createElement('div');
        controls.className = 'drum-line-controls';
        const toggle = control('toggle', line.on ? copy.on : copy.off, copy.lineEnabled(index + 1),
          () => ({ ...line, on: !line.on }));
        toggle.setAttribute('aria-pressed', String(line.on));
        const fewer = control('fewer', '−', copy.fewerSlots(index + 1), () => resizeDrumLine(line, -1));
        const more = control('more', '+', copy.moreSlots(index + 1), () => resizeDrumLine(line, 1));
        fewer.setAttribute('aria-disabled', String(line.slots.length === 1));
        more.setAttribute('aria-disabled', String(line.slots.length === 4));
        controls.append(toggle, fewer, more);
        row.append(controls);
      }
      content.append(row);
      return slots;
    });
    code.replaceChildren(content);
    if (activeLine !== undefined && activeControl) {
      code.querySelector<HTMLButtonElement>(`[data-line="${activeLine}"] [data-control="${activeControl}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  function renderGuide() {
    const last = loop.length === guidedDrumLoop.length;
    explanation.textContent = copy.lines[loop.length - 1];
    next.textContent = last ? copy.done : copy.next;
    skip.hidden = last;
  }

  function closeGuide() {
    guide.hidden = true;
    renderCode();
    play.focus();
  }

  function updateLoop() {
    void audio.setLoop(loop).catch(error => {
      console.error('Drum Loop edit failed', error);
      status.textContent = instrumentDemo.audioError;
    });
  }

  function playLoop() {
    status.textContent = '';
    if (melody.disabled) prepareMelody();
    const current = opening;
    void audio.play(loop).catch(error => {
      if (current !== opening) return;
      console.error('Drum Loop playback failed', error);
      status.textContent = instrumentDemo.audioError;
    });
  }

  function selectedMelody() {
    return melody.checked ? { instrument, voice: instrument === 'voice' ? voice : undefined } : undefined;
  }

  function updateMelody() {
    status.textContent = '';
    try {
      audio.setMelody(selectedMelody());
    } catch (error) {
      console.error('Melody playback failed', error);
      status.textContent = instrumentDemo.audioError;
    }
  }

  function prepareMelody() {
    const current = opening;
    void audio.prepareMelody().then(() => {
      if (current === opening) melody.disabled = false;
    }).catch(error => {
      if (current !== opening) return;
      console.error('Melody preparation failed', error);
      status.textContent = instrumentDemo.audioError;
    });
  }

  function loadKeptLoop(entry: KeptDrumLoop) {
    loop = fillDrumLoop(entry.lines);
    closeGuide();
    playLoop();
  }

  const keeper = setupDrumKeeper(view, drumKeeper, voiceKeeper, () => loop, loadKeptLoop);

  importButton.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file) return;
    const visit = opening;
    const selection = ++importSelection;
    let imported: DrumLoop | undefined;
    try {
      const bytes = await file.arrayBuffer();
      imported = parseDrumLoop(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      imported = undefined;
    }
    if (visit !== opening || selection !== importSelection) return;
    if (imported) {
      void keeper.choosePicture(imported, importButton);
    } else {
      keeper.report(drumKeeper.importFailed(productName));
    }
  });

  function exportName(extension: 'txt' | 'wav') {
    const picture = keeper.selectedPicture();
    return `staffweave-drum-loop${picture ? `-${picture}` : ''}.${extension}`;
  }

  exportCode.addEventListener('click', () => {
    const text = `// Made with ${productName}\n${portableStrudelCode(drumLoopCode(visibleLoop()))}\n`;
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), exportName('txt'));
  });
  openCode.addEventListener('click', () => {
    const lines = drumLoopCode(visibleLoop());
    opening++;
    audio.stop();
    view.hidden = true;
    keeper.reset();
    openInCode(lines);
  });
  exportSound.addEventListener('click', async () => {
    const filename = exportName('wav');
    const current = opening;
    exportStatus.textContent = '';
    try {
      const buffer = await audio.render(loop, selectedMelody());
      downloadBlob(pcmWav(buffer.getChannelData(0), buffer.sampleRate), filename);
    } catch (error) {
      console.error('Drum Loop export failed', error);
      if (current === opening) exportStatus.textContent = copy.exportFailed;
    }
  });

  melody.addEventListener('change', updateMelody);
  next.addEventListener('click', () => {
    if (loop.length === guidedDrumLoop.length) {
      closeGuide();
      return;
    }
    loop = guidedDrumLoop.slice(0, loop.length + 1);
    renderCode();
    updateLoop();
    renderGuide();
  });
  skip.addEventListener('click', () => {
    loop = guidedDrumLoop;
    updateLoop();
    closeGuide();
  });
  play.addEventListener('click', playLoop);
  stop.addEventListener('click', audio.stop);
  back.addEventListener('click', () => {
    opening++;
    audio.stop();
    view.hidden = true;
    keeper.reset();
    returnToDemo();
  });
  window.addEventListener('pagehide', () => {
    opening++;
    audio.stop();
  });

  function open(loaded?: { loop: DrumLoop; note: string }) {
    const current = ++opening;
    exportStatus.textContent = loaded?.note ?? '';
    melody.disabled = true;
    melody.checked = false;
    instrument = 'piano';
    instruments[0].checked = true;
    voice = sessionVoice();
    voiceLabel.hidden = !voice;
    updateMelody();
    loop = loaded ? fillDrumLoop(loaded.loop) : guidedDrumLoop.slice(0, 1);
    guide.hidden = !!loaded;
    weave.replaceChildren();
    renderCode();
    renderGuide();
    view.hidden = false;
    document.title = `${copy.open} · ${productName}`;
    heading.focus();
    void keeper.open();
    playLoop();
    if (!voice) {
      void listKeptVoices().then(entries => {
        if (current !== opening) return;
        voice = entries[0]?.sound;
        voiceLabel.hidden = !voice;
      }).catch(error => console.error('Kept Voice Sounds could not be loaded', error));
    }
  }

  return { open: () => open(), openLoop: (loop: DrumLoop, note: string) => open({ loop, note }) };
}
