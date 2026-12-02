import { Dot, Formatter, Stave, StaveNote } from 'vexflow/bravura';
import { createStaffCanvas, drawLoomStave, createSoundingKnot } from './staff-engraving';
import { measures } from './phrase';
import type { WrittenPitch } from './naming';
import type { RhythmMeasure } from './rhythm';
import { writtenDemoPitch, type DemoSymbol } from './instrument-demo-score';

function staffKey(pitch?: WrittenPitch) {
  return pitch ? `${pitch.step.toLowerCase()}/${pitch.octave}` : 'b/4';
}

export function revealStaffNote(viewport: HTMLElement, note: HTMLElement | SVGElement, margin = 0) {
  const bounds = note.getBoundingClientRect();
  const visible = viewport.getBoundingClientRect();
  // Round outward so integer scroll positions reveal the whole note.
  if (bounds.left - margin < visible.left) {
    viewport.scrollLeft += Math.floor(bounds.left - margin - visible.left);
  } else if (bounds.right + margin > visible.right) {
    viewport.scrollLeft += Math.ceil(bounds.right + margin - visible.right);
  }
}

function quarterSymbol(pitch?: WrittenPitch) {
  return new StaveNote({
    clef: 'treble',
    keys: [staffKey(pitch)],
    duration: pitch ? 'q' : 'qr',
    autoStem: true,
  });
}

function symbolPosition(note: StaveNote) {
  return {
    x: (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2,
    y: note.getYs()[0],
  };
}

const systemMargin = 10;
const systemHeight = 124;

function drawMeasures(
  container: HTMLDivElement, measures: StaveNote[][], preferredWidth: number, available = Infinity, beam = false,
) {
  const columns = Math.min(measures.length, Math.max(1, Math.floor((available - 2 * systemMargin) / preferredWidth)));
  const width = Math.min(preferredWidth, available - 2 * systemMargin);
  const { context } = createStaffCanvas(
    container, width * columns + 2 * systemMargin, systemHeight * Math.ceil(measures.length / columns),
  );

  return measures.flatMap((notes, index) => {
    const column = index % columns;
    const system = Math.floor(index / columns);
    const staff = new Stave(systemMargin + width * column, 4 + systemHeight * system, width);
    if (column === 0) staff.addClef('treble');
    if (index === 0) staff.addTimeSignature('4/4');
    const end = column === columns - 1 || index === measures.length - 1;
    drawLoomStave(staff, context, column === 0, end);
    Formatter.FormatAndDraw(context, staff, notes, { autoBeam: beam });
    return notes.map(note => ({ ...symbolPosition(note), system, labelY: (system + 1) * systemHeight - 22 }));
  });
}

export function observeStaffWidth(viewport: HTMLElement, draw: (width: number) => void) {
  let previousWidth = 0;
  let pending = false;

  function layout() {
    const width = Math.floor(viewport.getBoundingClientRect().width);
    if (width <= 2 * systemMargin || width === previousWidth) return;
    previousWidth = width;
    draw(width);
  }

  new ResizeObserver(() => {
    if (pending) return;
    pending = true;
    // Engraving can change the observed height, so write after resize notifications.
    requestAnimationFrame(() => {
      pending = false;
      layout();
    });
  }).observe(viewport);
  return layout;
}

export async function drawStaff(container: HTMLDivElement, controls: HTMLButtonElement[], viewport: HTMLElement) {
  await document.fonts.ready;
  observeStaffWidth(viewport, available => {
    const positions = drawMeasures(container, measures.map(measure => measure.map(quarterSymbol)), 290, available);
    positions.forEach(({ x, y }, index) => {
      const control = controls[index];
      control.style.left = `${x}px`;
      control.style.top = `${y}px`;
      control.hidden = false;
    });
  });
}

export function drawDemoStaff(
  container: HTMLDivElement,
  measures: readonly (readonly DemoSymbol[])[],
  available: number,
) {
  const notes = measures.map(measure => measure.map(symbol => {
    const pitch = 'pitch' in symbol ? writtenDemoPitch(symbol.pitch) : undefined;
    const note = new StaveNote({ keys: [staffKey(pitch)], duration: symbol.duration, autoStem: true });
    if (symbol.duration === '8d') Dot.buildAndAttach([note], { all: true });
    return note;
  }));
  const allPositions = drawMeasures(container, notes, 218, available, true);
  const allNotes = notes.flat();
  const positions = allPositions.filter((_, index) => !allNotes[index].isRest());
  const melody = allNotes.filter(note => !note.isRest());

  function drawGhost(index: number, step: string) {
    const asked = melody[index];
    const { x, system, labelY } = positions[index];
    const previous = positions[index - 1];
    const next = positions[index + 1];
    const before = previous?.system === system ? x - previous.x : 0;
    const after = next?.system === system ? next.x - x : 0;
    // Use the wider gap between noteheads so the ghost does not cover the tune.
    const offset = after > before ? after / 2 : -before / 2;
    const note = quarterSymbol({ step, octave: 4 }).setStave(asked.checkStave());
    note.setTickContext(asked.checkTickContext());
    note.setXShift(offset);
    const context = note.checkContext();
    const element: SVGGElement = context.openGroup();
    element.classList.add('reading-ghost-note');
    note.drawLedgerLines();
    // The notehead shows pitch alone without suggesting another beat in the melody.
    note.noteHeads[0].setX(note.getNoteHeadBeginX()).draw();
    context.closeGroup();
    return { element, x: x + offset, labelY };
  }

  return { positions, drawGhost };
}

export function drawQuestion(container: HTMLDivElement, pitch: WrittenPitch | undefined) {
  const { context } = createStaffCanvas(container, 180, 124);
  const staff = new Stave(10, 4, 160).addClef('treble');
  drawLoomStave(staff, context);
  Formatter.FormatAndDraw(context, staff, [quarterSymbol(pitch)]);
}

function drawSingleMeasure(
  container: HTMLDivElement,
  pitches: readonly (WrittenPitch | undefined)[],
  stave: Stave,
  { width, height }: { width: number; height: number },
) {
  const { context } = createStaffCanvas(container, width, height);
  drawLoomStave(stave, context);
  const notes = pitches.map(quarterSymbol);
  Formatter.FormatAndDraw(context, stave, notes);
  return notes;
}

export function drawRhythmMeasure(container: HTMLDivElement, measure: RhythmMeasure) {
  const width = 260;
  const stave = new Stave(4, 4, width - 8).addClef('treble').addTimeSignature('4/4');
  const notes = drawSingleMeasure(container, measure, stave, { width, height: 124 });
  return notes.map(symbolPosition);
}

export function drawTuneMeasure(container: HTMLDivElement, measure: RhythmMeasure, width: number, opening: boolean) {
  const stave = new Stave(4, 4, width - 8).addClef('treble');
  if (opening) stave.addTimeSignature('4/4');
  const notes = drawSingleMeasure(container, measure, stave, { width, height: 112 });
  return notes.map(symbolPosition);
}

export function drawBackstageMeasure(container: HTMLDivElement, pitches: RhythmMeasure, width: number) {
  const height = 72;
  const stave = new Stave(4, -12, width - 8, { spacingBetweenLinesPx: 8 }).addClef('treble');
  const notes = drawSingleMeasure(container, pitches, stave, { width, height });
  container.style.removeProperty('width');
  const svg = container.querySelector('svg')!;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  return {
    notes: notes.map(note => {
      const { x, y } = symbolPosition(note);
      const element = note.getSVGElement()!;
      element.prepend(createSoundingKnot(x, y));
      return { element, x, y };
    }),
    drawSounding(index: number, pitch: WrittenPitch) {
      const written = notes[index];
      const note = quarterSymbol(pitch).setStave(stave).setTickContext(written.checkTickContext());
      // Let the written and sounding pitches both remain visible until the edit takes effect.
      note.setXShift(-13);
      const context = stave.checkContext();
      const element: SVGGElement = context.openGroup();
      note.setContext(context).draw();
      context.closeGroup();
      const { x, y } = symbolPosition(note);
      element.prepend(createSoundingKnot(x, y));
      return element;
    },
  };
}

export function drawTunePicture(measures: readonly RhythmMeasure[]) {
  const container = document.createElement('div');
  drawMeasures(container, measures.map(measure => measure.map(quarterSymbol)), 210);
  const picture = container.querySelector('svg')!;
  picture.style.removeProperty('width');
  picture.style.removeProperty('height');
  picture.setAttribute('viewBox', '0 24 440 96');
  picture.setAttribute('height', '96');
  picture.setAttribute('aria-hidden', 'true');
  return picture;
}
