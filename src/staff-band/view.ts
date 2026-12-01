import type { Pattern } from '@strudel/core';
import { Accidental, Beam, Dot, Formatter, Fraction, GhostNote, Renderer, Stave, StaveNote, StaveTie, Voice } from 'vexflow/bravura';
import { pitchName, type WrittenPitch } from '../naming';
import {
  createStaffBandReader, writtenSteps,
  type StaffBandItem, type StaffBandMarkReason, type StaffBandMeasure, type WrittenValue,
} from './reading';
import './style.css';

interface StaffBandLabels {
  name: string;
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

function xAt(timing: readonly TimePosition[], onset: number) {
  const index = timing.findIndex(point => point.onset > onset);
  const from = timing[index - 1];
  const to = timing[index];
  return from.x + (to.x - from.x) * (onset - from.onset) / (to.onset - from.onset);
}

function measureWidth(measure: StaffBandMeasure) {
  return Math.max(232, 100 + measure.items.length * 22);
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

  const notes: EngravedNote[] = [];
  let previousTiedNote: StaveNote | undefined;
  for (const { item, note } of written) {
    if (item.kind === 'rest') continue;
    const noteElement = note.getSVGElement()!;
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

  const svg = art.querySelector('svg')!;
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
  container.classList.add('staff-band');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', options.labels.name);
  container.replaceChildren();

  const readMeasure = createStaffBandReader(pattern, options);
  const measures = Array.from({ length: options.measureCount }, (_, cycle) => readMeasure(cycle));
  const width = Math.max(...measures.map(measureWidth));
  for (const measure of measures) {
    container.append(engraveStaffBandMeasure(measure, { ...options, width }).element);
  }
}
