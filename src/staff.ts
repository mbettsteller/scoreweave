import { Dot, Formatter, Renderer, Stave, StaveNote } from 'vexflow/bravura';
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

function drawMeasures(container: HTMLDivElement, measures: StaveNote[][], width: number, beam = false) {
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(width * measures.length + 20, 124);
  const context = renderer.getContext();
  return measures.flatMap((notes, index) => {
    const staff = new Stave(10 + width * index, 4, width);
    if (index === 0) staff.addClef('treble').addTimeSignature('4/4');
    staff.setContext(context).draw();
    Formatter.FormatAndDraw(context, staff, notes, { autoBeam: beam });
    return notes.map(symbolPosition);
  });
}

export async function drawStaff(container: HTMLDivElement, controls: HTMLButtonElement[]) {
  await document.fonts.ready;
  const positions = drawMeasures(container, measures.map(measure => measure.map(quarterSymbol)), 290);
  positions.forEach(({ x, y }, index) => {
    const control = controls[index];
    control.style.left = `${x}px`;
    control.style.top = `${y}px`;
    control.hidden = false;
  });
}

export function drawDemoStaff(
  container: HTMLDivElement,
  measures: readonly (readonly DemoSymbol[])[],
) {
  const notes = measures.map(measure => measure.map(symbol => {
    const pitch = 'pitch' in symbol ? writtenDemoPitch(symbol.pitch) : undefined;
    const note = new StaveNote({ keys: [staffKey(pitch)], duration: symbol.duration, autoStem: true });
    if (symbol.duration === '8d') Dot.buildAndAttach([note], { all: true });
    return note;
  }));
  const allPositions = drawMeasures(container, notes, 218, true);
  const allNotes = notes.flat();
  const positions = allPositions.filter((_, index) => !allNotes[index].isRest());
  const melody = allNotes.filter(note => !note.isRest());

  function drawGhost(index: number, step: string) {
    const asked = melody[index];
    const position = positions[index].x;
    const before = position - (positions[index - 1]?.x ?? position);
    const after = (positions[index + 1]?.x ?? position) - position;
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
    return { element, x: position + offset };
  }

  return { positions, drawGhost };
}

export function drawQuestion(container: HTMLDivElement, pitch: WrittenPitch | undefined) {
  container.replaceChildren();
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(180, 124);
  container.querySelector('svg')!.setAttribute('aria-hidden', 'true');
  const context = renderer.getContext();
  const staff = new Stave(10, 4, 160).addClef('treble').setContext(context);
  staff.draw();
  Formatter.FormatAndDraw(context, staff, [quarterSymbol(pitch)]);
}

function drawSingleMeasure(
  container: HTMLDivElement,
  pitches: readonly (WrittenPitch | undefined)[],
  stave: Stave,
  { width, height, currentColor = false }: { width: number; height: number; currentColor?: boolean },
) {
  container.replaceChildren();
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const context = renderer.getContext();
  if (currentColor) context.setFillStyle('currentColor').setStrokeStyle('currentColor');
  stave.setContext(context).draw();
  const notes = pitches.map(quarterSymbol);
  Formatter.FormatAndDraw(context, stave, notes);
  return notes;
}

export function drawRhythmMeasure(container: HTMLDivElement, measure: RhythmMeasure) {
  const stave = new Stave(10, 4, 212).addClef('treble').addTimeSignature('4/4');
  const notes = drawSingleMeasure(container, measure, stave, { width: 232, height: 124 });
  container.querySelector('svg')!.setAttribute('aria-hidden', 'true');
  return notes.map(symbolPosition);
}

export function drawTuneMeasure(container: HTMLDivElement, measure: RhythmMeasure, width: number, opening: boolean) {
  const stave = new Stave(4, 4, width - 8).addClef('treble');
  if (opening) stave.addTimeSignature('4/4');
  const notes = drawSingleMeasure(container, measure, stave, { width, height: 112, currentColor: true });
  return notes.map(symbolPosition);
}

export function drawBackstageMeasure(container: HTMLDivElement, pitches: RhythmMeasure, width: number) {
  const height = 72;
  const stave = new Stave(4, -12, width - 8, { spacingBetweenLinesPx: 8 }).addClef('treble');
  const notes = drawSingleMeasure(container, pitches, stave, { width, height, currentColor: true });
  container.style.removeProperty('width');
  const svg = container.querySelector('svg')!;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  return {
    notes: notes.map(note => ({ element: note.getSVGElement()!, ...symbolPosition(note) })),
    drawSounding(index: number, pitch: WrittenPitch) {
      const written = notes[index];
      const note = quarterSymbol(pitch).setStave(stave).setTickContext(written.checkTickContext());
      // Let the written and sounding pitches both remain visible until the edit takes effect.
      note.setXShift(-13);
      const context = stave.checkContext();
      const element: SVGGElement = context.openGroup();
      note.setContext(context).draw();
      context.closeGroup();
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
