import type { Pattern } from '@strudel/core';
import { Accidental, Beam, Dot, Formatter, Fraction, GhostNote, Renderer, Stave, StaveNote, StaveTie, Voice, prefix } from 'vexflow/bravura';
import { pitchName, type WrittenPitch } from '../naming';
import {
  createStaffBandReader, writtenSteps,
  type StaffBandItem, type StaffBandMarkReason, type StaffBandMeasure, type WrittenValue,
} from './reading';
import './style.css';

interface StaffBandLabels {
  name: string;
  audition: (note: string) => string;
  measure: (number: number, items: string[]) => string;
  mark: (reason: string) => string;
  continued: string;
  tied: (values: string[]) => string;
  notes: Record<WrittenValue, string>;
  rests: Record<WrittenValue, string>;
  reasons: Record<StaffBandMarkReason, string>;
}

interface EngraveOptions {
  language: string;
  labels: StaffBandLabels;
  width?: number;
}

interface StaffBandOptions extends EngraveOptions {
  measureCount: number;
  audition?: (pitch: WrittenPitch) => void;
}

const vexDuration: Record<WrittenValue, string> = {
  whole: 'w',
  half: 'h',
  'dotted-quarter': 'qd',
  quarter: 'q',
  'dotted-eighth': '8d',
  eighth: '8',
  sixteenth: '16',
};

const vexAccidental = { flat: 'b', sharp: '#', 'double-flat': 'bb', 'double-sharp': '##' };
const stepsPerCycle = writtenSteps.whole;

interface EngravedNote {
  onset: number;
  end: number;
  pitch: WrittenPitch;
  x: number;
  y: number;
  elements: SVGElement[];
}

interface TimePosition {
  onset: number;
  x: number;
}

function duration(item: StaffBandItem) {
  return writtenSteps[item.duration] / stepsPerCycle;
}

function describeMeasure(measure: StaffBandMeasure, { labels, language }: EngraveOptions) {
  const summaries = measure.marks.map(mark => ({ onset: mark.onset, text: labels.mark(labels.reasons[mark.reason]) }));
  let tiedValues: string[] = [];
  let onset = 0;
  for (const item of measure.items) {
    if (item.kind === 'rest') {
      summaries.push({ onset: item.onset, text: labels.rests[item.duration] });
      continue;
    }
    if (!tiedValues.length) onset = item.onset;
    tiedValues.push(labels.notes[item.duration]);
    if (item.tieToNext) continue;
    const value = tiedValues.length > 1 ? labels.tied(tiedValues) : tiedValues[0];
    summaries.push({ onset, text: `${pitchName(item.pitch, language)} ${value}` });
    tiedValues = [];
  }
  summaries.sort((first, second) => first.onset - second.onset);
  return labels.measure(measure.cycle + 1, summaries.length ? summaries.map(({ text }) => text) : [labels.continued]);
}

function staveNote(item: StaffBandItem, clef: StaffBandMeasure['clef']) {
  const pitch = item.kind === 'note' ? item.pitch : undefined;
  const accidental = pitch?.accidental ? vexAccidental[pitch.accidental] : '';
  const key = pitch ? `${pitch.step.toLowerCase()}${accidental}/${pitch.octave}` : 'b/4';
  const rhythm = vexDuration[item.duration];
  const note = new StaveNote({ clef, keys: [key], duration: pitch ? rhythm : rhythm + 'r', autoStem: true });
  if (rhythm.endsWith('d')) Dot.buildAndAttach([note], { all: true });
  return note;
}

function ghostNote(length: number) {
  const note = new GhostNote('w');
  note.setDuration(new Fraction(length * stepsPerCycle, stepsPerCycle));
  return note;
}

function measureSymbols(measure: StaffBandMeasure) {
  const layout: { onset: number; note: StaveNote | GhostNote }[] = [];
  const written: { item: StaffBandItem; note: StaveNote }[] = [];
  let end = 0;
  for (const item of measure.items) {
    if (item.onset > end) layout.push({ onset: end, note: ghostNote(item.onset - end) });
    const note = staveNote(item, measure.clef);
    layout.push({ onset: item.onset, note });
    written.push({ item, note });
    end = item.onset + duration(item);
  }
  if (end < 1) layout.push({ onset: end, note: ghostNote(1 - end) });
  return { layout, written };
}

function noteX(note: StaveNote | GhostNote) {
  return note instanceof StaveNote
    ? (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2
    : note.getAbsoluteX();
}

function xAt(timing: readonly TimePosition[], onset: number, nextMeasureX?: number) {
  const index = timing.findIndex(point => point.onset > onset);
  const from = timing[index - 1];
  const to = timing[index];
  const end = to.onset === 1 ? nextMeasureX ?? to.x : to.x;
  return from.x + (end - from.x) * (onset - from.onset) / (to.onset - from.onset);
}

function measureWidth(measure: StaffBandMeasure) {
  return Math.max(232, 100 + measure.items.length * 22);
}

function setOffscreen(element: HTMLElement, offscreen: boolean) {
  element.inert = offscreen;
  if (offscreen) element.setAttribute('aria-hidden', 'true');
  else element.removeAttribute('aria-hidden');
}

export function engraveStaffBandMeasure(measure: StaffBandMeasure, options: EngraveOptions) {
  const element = document.createElement('div');
  element.className = 'staff-band-measure';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', describeMeasure(measure, options));

  const art = document.createElement('div');
  art.className = 'staff-band-art';
  element.append(art);
  const width = Math.max(options.width ?? 0, measureWidth(measure));
  const height = 124;
  const renderer = new Renderer(art, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const context = renderer.getContext();
  context.setFillStyle('currentColor').setStrokeStyle('currentColor');
  const stave = new Stave(4, 0, width - 8).addClef(measure.clef);
  if (measure.cycle === 0) stave.addTimeSignature('4/4');
  stave.setContext(context).draw();
  const { layout, written } = measureSymbols(measure);
  const voice = new Voice('4/4').addTickables(layout.map(({ note }) => note));
  Accidental.applyAccidentals([voice], 'C');
  const beams = Beam.applyAndGetBeams(voice);
  new Formatter().joinVoices([voice]).formatToStave([voice], stave, { stave });
  voice.setContext(context).setStave(stave).drawWithStyle();
  beams.forEach(beam => beam.setContext(context).drawWithStyle());

  const svg = art.querySelector('svg')!;
  const notes: EngravedNote[] = [];
  let previousTiedNote: StaveNote | undefined;
  for (const { item, note } of written) {
    if (item.kind === 'rest') continue;
    const noteElement = svg.getElementById(prefix(note.getAttribute('id')!)) as SVGElement;
    const end = item.onset + duration(item);
    if (previousTiedNote) {
      new StaveTie({ firstNote: previousTiedNote, lastNote: note }).setContext(context).draw();
      const onsetNote = notes[notes.length - 1];
      onsetNote.end = end;
      onsetNote.elements.push(noteElement);
    } else {
      notes.push({ onset: item.onset, end, pitch: item.pitch, x: noteX(note), y: note.getYs()[0], elements: [noteElement] });
    }
    previousTiedNote = item.tieToNext ? note : undefined;
  }

  art.style.removeProperty('width');
  svg.style.removeProperty('width');
  svg.style.removeProperty('height');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  const timing = layout.map(({ onset, note }) => ({ onset, x: noteX(note) }));
  timing.push({ onset: 1, x: stave.getNoteEndX() });

  const explanation = document.createElement('p');
  explanation.className = 'staff-band-explanation';
  explanation.hidden = true;
  const marks = measure.marks.map(mark => {
    const reason = options.labels.reasons[mark.reason];
    const x = xAt(timing, mark.onset);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'staff-band-mark';
    button.setAttribute('aria-label', options.labels.mark(reason));
    button.style.left = `${100 * x / width}%`;
    const explain = () => {
      explanation.textContent = reason;
      explanation.hidden = false;
    };
    button.addEventListener('focus', explain);
    button.addEventListener('click', explain);
    button.addEventListener('blur', () => { explanation.hidden = true; });
    art.append(button);
    return { ...mark, x, element: button };
  });
  if (marks.length) element.append(explanation);

  return { element, width, height, notes, timing, marks };
}

export function drawStaffBand(container: HTMLElement, pattern: Pattern, options: StaffBandOptions) {
  const { measureCount } = options;
  container.classList.add('staff-band');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', options.labels.name);

  const viewport = document.createElement('div');
  const track = document.createElement('div');
  const playhead = document.createElement('span');
  const feedback = document.createElement('p');
  viewport.className = 'staff-band-viewport';
  track.className = 'staff-band-track';
  playhead.className = 'staff-band-playhead';
  playhead.setAttribute('aria-hidden', 'true');
  feedback.className = 'staff-band-feedback';
  feedback.setAttribute('role', 'status');
  viewport.append(track, playhead);
  container.replaceChildren(viewport);
  if (options.audition) container.append(feedback);

  let latest = createStaffBandReader(pattern, options);
  let revisions = [{ cycle: 0, read: latest }];
  const measures = new Map<number, ReturnType<typeof engraveStaffBandMeasure>>();
  const visibility = new IntersectionObserver(entries => {
    for (const { target, intersectionRatio } of entries) {
      if (target instanceof HTMLElement) {
        setOffscreen(target, intersectionRatio < (target instanceof HTMLButtonElement ? 0.5 : 0.001));
      }
    }
  }, { root: viewport, threshold: [0.001, 0.5] });
  let first = 0;
  let last = -1;
  let visibleCount = measureCount;
  let cellWidth = 0;
  let openingRatio = 0;
  let playheadX = 0;
  let origin = 0;
  let cycle: number | undefined;
  let work: number | undefined;
  let sounding: EngravedNote | undefined;

  function prepareAudition({ element, notes, width, height }: ReturnType<typeof engraveStaffBandMeasure>) {
    if (!options.audition) return;
    const art = element.querySelector<HTMLElement>('.staff-band-art')!;
    for (const { pitch, x, y } of notes) {
      const name = pitchName(pitch, options.language);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'staff-band-note';
      button.setAttribute('aria-label', options.labels.audition(name));
      button.style.left = `${x / width * 100}%`;
      button.style.top = `${y / height * 100}%`;
      button.addEventListener('click', () => {
        feedback.textContent = name;
        options.audition?.(pitch);
      });
      art.append(button);
    }
  }

  function discard(index: number, measure: ReturnType<typeof engraveStaffBandMeasure>) {
    visibility.unobserve(measure.element);
    measure.element.querySelectorAll('button').forEach(button => visibility.unobserve(button));
    measure.element.remove();
    measures.delete(index);
  }

  function showMeasures(from: number, to: number) {
    for (const [index, measure] of measures) {
      if (index >= from && index <= to) continue;
      discard(index, measure);
    }
    for (let index = to; index >= from; index--) {
      if (measures.has(index)) continue;
      let read = revisions[0].read;
      for (const revision of revisions) {
        if (revision.cycle > index) break;
        read = revision.read;
      }
      const measure = engraveStaffBandMeasure(read(index), options);
      prepareAudition(measure);
      measures.set(index, measure);
      setOffscreen(measure.element, true);
      track.insertBefore(measure.element, measures.get(index + 1)?.element ?? null);
      visibility.observe(measure.element);
      measure.element.querySelectorAll('button').forEach(button => {
        setOffscreen(button, true);
        visibility.observe(button);
      });
    }
    first = from;
    last = to;
  }

  function mark(note?: EngravedNote) {
    if (sounding === note) return;
    sounding?.elements.forEach(element => element.removeAttribute('data-sounding'));
    note?.elements.forEach(element => element.setAttribute('data-sounding', ''));
    sounding = note;
  }

  function render() {
    const index = Math.floor(cycle ?? 0);
    const measure = measures.get(index);
    if (!measure) {
      mark();
      return;
    }
    const onset = (cycle ?? 0) - index;
    const next = measures.get(index + 1);
    const nextX = next && measure.width * (1 + next.timing[0].x / next.width);
    const x = xAt(measure.timing, onset, nextX);
    origin = (cycle === undefined ? openingRatio : index + x / measure.width) * cellWidth - playheadX;
    track.style.transform = `translateX(${first * cellWidth - origin}px)`;
    mark(cycle === undefined ? undefined : measure.notes.find(note => note.onset <= onset && note.end > onset));
  }

  function resize() {
    const available = viewport.clientWidth;
    visibleCount = Math.max(measureCount, Math.min(4, Math.floor(available / 220)));
    if (cycle === undefined) showMeasures(0, visibleCount - 1);
    const opening = measures.get(0);
    if (opening && cycle === undefined) openingRatio = opening.timing[0].x / opening.width;
    playheadX = available / 4;
    // Fit the engraved measures to the right of the playhead, starting at the first note or rest.
    cellWidth = (available - playheadX) / (visibleCount - openingRatio);
    track.style.setProperty('--staff-band-measure-width', `${cellWidth}px`);
    render();
    if (cycle !== undefined) queueWindow(cycle);
  }

  function maintainWindow() {
    work = undefined;
    if (cycle === undefined || !cellWidth) return;
    const index = Math.floor(cycle);
    // Keep an extra measure ready for the right edge and interpolation across the barline.
    // After a clock jump, measures far behind the playhead are already out of view.
    const from = Math.max(0, index - 1, Math.min(index, Math.floor(origin / cellWidth)));
    showMeasures(from, index + visibleCount);
    while (revisions[1]?.cycle <= from) revisions.shift();
    render();
  }

  function queueWindow(position: number) {
    if (!cellWidth || work !== undefined) return;
    const index = Math.floor(position);
    if (index + visibleCount !== last || Math.min(index, Math.floor(origin / cellWidth)) > first) {
      work = window.setTimeout(maintainWindow, 0);
    }
  }

  function follow(position?: number) {
    cycle = position;
    if (position === undefined) {
      feedback.textContent = '';
      if (work !== undefined) window.clearTimeout(work);
      work = undefined;
      if (revisions[0].read !== latest) {
        for (const [index, measure] of measures) discard(index, measure);
      }
      revisions = [{ cycle: 0, read: latest }];
      resize();
      return;
    }
    render();
    queueWindow(position);
  }

  follow();
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);

  function replacePattern(next: Pattern, fromCycle = 0) {
    latest = createStaffBandReader(next, options);
    revisions = [...revisions.filter(revision => revision.cycle < fromCycle), { cycle: fromCycle, read: latest }];
    for (const [index, measure] of measures) {
      if (index >= fromCycle) discard(index, measure);
    }
    showMeasures(first, last);
    if (cycle === undefined) resize();
    else render();
  }

  function disconnect() {
    observer.disconnect();
    visibility.disconnect();
    if (work !== undefined) window.clearTimeout(work);
  }

  return { follow, replacePattern, disconnect };
}
