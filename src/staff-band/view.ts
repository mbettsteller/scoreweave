import type { Pattern } from '@strudel/core';
import { Accidental, Beam, Dot, Formatter, Fraction, GhostNote, Stave, StaveNote, StaveTie, Voice, prefix } from 'vexflow/bravura';
import { createStaffCanvas, createSoundingKnot, drawLoomStave } from '../staff-engraving';
import { pitchName, writtenPitchToken, type WrittenPitch } from '../naming';
import { createStaffBandDrag, type StaffBandDragOptions } from './drag-control';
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
}

interface StaffBandOptions extends EngraveOptions {
  measureCount: number;
  respectReducedMotion?: boolean;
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

const stepsPerCycle = writtenSteps.whole;

interface EngravedNoteHead {
  x: number;
  y: number;
  element: SVGElement;
}

interface EngravedNote {
  onset: number;
  end: number;
  pitch: WrittenPitch;
  heads: EngravedNoteHead[];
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
  const key = pitch ? writtenPitchToken(pitch, '/') : 'b/4';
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

function engraveStaffBandMeasure(measure: StaffBandMeasure, options: EngraveOptions, minimumWidth = 0) {
  const element = document.createElement('div');
  element.className = 'staff-band-measure';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', describeMeasure(measure, options));

  const art = document.createElement('div');
  art.className = 'staff-band-art';
  element.append(art);
  const preferredWidth = Math.max(measureWidth(measure), minimumWidth);
  const height = 124;
  const stave = new Stave(4, 0, preferredWidth - 8).addClef(measure.clef);
  if (measure.cycle === 0) stave.addTimeSignature('4/4');
  const { layout, written } = measureSymbols(measure);
  const voice = new Voice('4/4').addTickables(layout.map(({ note }) => note));
  voice.setStave(stave);
  Accidental.applyAccidentals([voice], 'C');
  const beams = Beam.applyAndGetBeams(voice);
  const formatter = new Formatter().joinVoices([voice]);
  const symbolWidth = formatter.preCalculateMinTotalWidth([voice]);
  const stavePadding = stave.getNoteStartX() + preferredWidth - stave.getNoteEndX() + Stave.defaultPadding;
  const width = Math.max(preferredWidth, Math.ceil(symbolWidth + stavePadding));
  stave.setWidth(width - 8);
  const { context, svg } = createStaffCanvas(art, width, height);
  drawLoomStave(stave, context);
  formatter.formatToStave([voice], stave, { stave });
  voice.setContext(context).setStave(stave).drawWithStyle();
  beams.forEach(beam => beam.setContext(context).drawWithStyle());

  const notes: EngravedNote[] = [];
  let previousTiedNote: StaveNote | undefined;
  for (const { item, note } of written) {
    if (item.kind === 'rest') continue;
    const element = svg.getElementById(prefix(note.noteHeads[0].getAttribute('id')!)) as SVGElement;
    element.classList.add('staff-band-notehead');
    const ink = note.getHeadInk()[0];
    const head = { x: ink.getX() + ink.getW() / 2, y: ink.getY() + ink.getH() / 2, element };
    element.before(createSoundingKnot(head.x, head.y));
    const end = item.onset + duration(item);
    if (previousTiedNote) {
      new StaveTie({ firstNote: previousTiedNote, lastNote: note }).setContext(context).draw();
      const onsetNote = notes[notes.length - 1];
      onsetNote.end = end;
      onsetNote.heads.push(head);
    } else {
      notes.push({ onset: item.onset, end, pitch: item.pitch, heads: [head] });
    }
    previousTiedNote = item.tieToNext ? note : undefined;
  }

  art.style.removeProperty('width');
  svg.style.removeProperty('width');
  svg.style.removeProperty('height');
  const timing = layout.map(({ onset, note }) => ({ onset, x: noteX(note) }));
  timing.push({ onset: 1, x: stave.getNoteEndX() });

  const explanation = document.createElement('p');
  explanation.className = 'staff-band-explanation';
  explanation.hidden = true;
  for (const mark of measure.marks) {
    const reason = options.labels.reasons[mark.reason];
    const x = xAt(timing, mark.onset);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'staff-band-mark';
    button.setAttribute('aria-label', options.labels.mark(reason));
    const tag = document.createElement('div');
    tag.className = 'staff-band-mark-row';
    tag.style.setProperty('--mark-x', `${100 * x / width}%`);
    button.textContent = reason;
    const explain = () => {
      explanation.textContent = reason;
      explanation.hidden = false;
    };
    button.addEventListener('focus', explain);
    button.addEventListener('click', explain);
    button.addEventListener('blur', () => { explanation.hidden = true; });
    tag.append(button);
    element.append(tag);
  }
  if (measure.marks.length) element.append(explanation);

  return { element, art, svg, width, height, notes, timing, stepHeight: stave.getSpacingBetweenLines() / 2 };
}

export function drawStaffBand(container: HTMLElement, pattern: Pattern, options: StaffBandOptions) {
  const { measureCount } = options;
  const reducedMotion = options.respectReducedMotion && matchMedia('(prefers-reduced-motion: reduce)');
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

  interface Revision {
    cycle: number;
    pattern: Pattern;
    read?: ReturnType<typeof createStaffBandReader>;
  }

  let latest = prepareRevision(pattern, 0);
  let revisions = [latest];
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
  let drag: ReturnType<typeof createStaffBandDrag> | undefined;
  let pinnedAvailable = 0;
  let pinnedRevision: Revision | undefined;

  function visibleMeasures(available: number) {
    return Math.max(measureCount, Math.min(4, Math.floor(available / 220)));
  }

  function prepareRevision(pattern: Pattern, cycle: number): Revision {
    const available = viewport.clientWidth;
    // The Tune can prepare its band while the page is still hidden.
    const read = available ? createStaffBandReader(pattern, { measureCount: visibleMeasures(available) }) : undefined;
    return { cycle, pattern, read };
  }

  function prepareAudition({ art, notes, width, height }: ReturnType<typeof engraveStaffBandMeasure>) {
    if (!options.audition) return;
    const heads = notes.flatMap(({ pitch, heads }) => heads.map(({ x, y }) => ({ pitch, x, y })));
    for (const [index, { pitch, x, y }] of heads.entries()) {
      const name = pitchName(pitch, options.language);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'staff-band-note';
      button.setAttribute('aria-label', options.labels.audition(name));
      button.style.left = `${x / width * 100}%`;
      button.style.top = `${y / height * 100}%`;
      const left = heads[index - 1];
      const right = heads[index + 1];
      // Fit targets between adjacent note heads and keep them inside the measure.
      const spacing = Math.min(2 * x, 2 * (width - x), left ? x - left.x : width, right ? right.x - x : width);
      button.style.setProperty('--staff-band-note-spacing', `${spacing / width * 100}%`);
      const verticalSpace = Math.min(y, height - y) * 2;
      button.style.setProperty('--staff-band-note-height', `${verticalSpace / height * 100}%`);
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

  function revisionAt(index: number) {
    let revision = revisions[0];
    for (const candidate of revisions) {
      if (candidate.cycle > index) break;
      revision = candidate;
    }
    return revision;
  }

  function showMeasures(from: number, to: number) {
    for (const [index, measure] of measures) {
      if (index >= from && index <= to) continue;
      discard(index, measure);
    }
    for (let index = to; index >= from; index--) {
      if (measures.has(index)) continue;
      const revision = revisionAt(index);
      const read = revision.read ??= createStaffBandReader(revision.pattern, { measureCount: visibleCount });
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
    sounding?.heads.forEach(({ element }) => element.removeAttribute('data-sounding'));
    note?.heads.forEach(({ element }) => element.setAttribute('data-sounding', ''));
    sounding = note;
  }

  function showPinnedMeasures(index: number, controls: ReturnType<typeof createStaffBandDrag>) {
    const available = viewport.clientWidth;
    if (!available) return;
    // Both rows remain visible on a phone, with room between heads for full-sized controls.
    const columns = available >= 576 ? 2 : 1;
    const width = Math.floor(available / columns);
    const revision = revisionAt(index);
    if (pinnedAvailable !== available) controls.cancel();
    if (pinnedAvailable === available && pinnedRevision === revision) return;

    const activeElement = document.activeElement;
    const focused = track.contains(activeElement) && activeElement?.getAttribute('data-note-position');
    for (const [position, measure] of measures) discard(position, measure);
    pinnedAvailable = available;
    pinnedRevision = revision;
    track.style.setProperty('--staff-band-columns', String(columns));
    const read = createStaffBandReader(revision.pattern, { measureCount: 2 });
    for (let position = 0; position < 2; position++) {
      const measure = engraveStaffBandMeasure(read(position), options, width);
      for (const note of measure.notes) controls.addNote(position, measure, note);
      measures.set(position, measure);
      track.append(measure.element);
    }
    if (focused) track.querySelector<HTMLElement>(`[data-note-position="${focused}"]`)?.focus({ preventScroll: true });
    while (revisions[1]?.cycle <= index) revisions.shift();
  }

  function render() {
    const index = Math.floor(cycle ?? 0);
    if (drag) showPinnedMeasures(index, drag);
    const measure = measures.get(drag ? index % 2 : index);
    if (!measure) {
      mark();
      return;
    }
    const onset = (cycle ?? 0) - index;
    if (!drag) {
      const next = measures.get(index + 1);
      const nextX = next && measure.width * (1 + next.timing[0].x / next.width);
      const x = reducedMotion && reducedMotion.matches ? measure.timing[0].x : xAt(measure.timing, onset, nextX);
      origin = (cycle === undefined ? openingRatio : index + x / measure.width) * cellWidth - playheadX;
      track.style.transform = `translateX(${first * cellWidth - origin}px)`;
    }
    mark(cycle === undefined ? undefined : measure.notes.find(note => note.onset <= onset && note.end > onset));
  }

  function resize() {
    if (drag) {
      render();
      return;
    }
    const available = viewport.clientWidth;
    if (!available) return;
    visibleCount = visibleMeasures(available);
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
    if (drag || !cellWidth || work !== undefined) return;
    const index = Math.floor(position);
    if (index + visibleCount !== last || Math.min(index, Math.floor(origin / cellWidth)) > first) {
      work = window.setTimeout(maintainWindow, 0);
    }
  }

  function follow(position?: number) {
    cycle = position;
    if (position === undefined) {
      drag?.cancel();
      feedback.textContent = '';
      if (work !== undefined) window.clearTimeout(work);
      work = undefined;
      if (!drag && revisions[0] !== latest) {
        for (const [index, measure] of measures) discard(index, measure);
      }
      latest.cycle = 0;
      revisions = [latest];
      resize();
      return;
    }
    render();
    queueWindow(position);
  }

  follow();
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);

  function refreshMeasures(fromCycle: number) {
    if (drag) {
      render();
      return;
    }
    for (const [index, measure] of measures) {
      if (index >= fromCycle) discard(index, measure);
    }
    if (cycle === undefined) {
      resize();
      return;
    }
    showMeasures(first, last);
    render();
  }

  function replacePattern(next: Pattern, fromCycle = 0) {
    latest = prepareRevision(next, fromCycle);
    revisions = [...revisions.filter(revision => revision.cycle < fromCycle), latest];
    refreshMeasures(fromCycle);
  }

  function refreshPatterns(next: Pattern, updateEarlier: (pattern: Pattern) => Pattern) {
    revisions = revisions.map(revision => {
      const updated = revision === latest ? next : updateEarlier(revision.pattern);
      return prepareRevision(updated, revision.cycle);
    });
    latest = revisions[revisions.length - 1];
    refreshMeasures(0);
  }

  /** Enable drag on the two pinned measures. Passing no options resumes the scrolling band. */
  function setNoteDrag(settings?: StaffBandDragOptions) {
    if (!settings && !drag) return;
    if (work !== undefined) window.clearTimeout(work);
    work = undefined;
    drag?.disconnect();
    for (const [index, measure] of measures) discard(index, measure);
    pinnedRevision = undefined;
    first = 0;
    last = -1;
    drag = settings && createStaffBandDrag(viewport, feedback, options.language, settings);
    container.toggleAttribute('data-note-drag', Boolean(drag));
    playhead.hidden = Boolean(drag);
    if (drag) track.style.removeProperty('transform');
    if (drag || options.audition) container.append(feedback);
    else feedback.remove();
    resize();
  }

  function disconnect() {
    drag?.disconnect();
    track.querySelectorAll('.staff-band-drag-note').forEach(button => button.remove());
    observer.disconnect();
    visibility.disconnect();
    if (work !== undefined) window.clearTimeout(work);
  }

  return { follow, replacePattern, refreshPatterns, setNoteDrag, disconnect };
}
