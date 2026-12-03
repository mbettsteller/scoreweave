import type { Pattern } from '@strudel/core';
import { snapDraggedPitch } from '../intro/drag-pitch';
import { rewriteDraggedNote } from '../intro/drag-source';
import { pitchName, writtenPitchToken, type WrittenPitch } from '../naming';
import { beatsPerMeasure, cMajorPitches } from '../phrase';
import type { RhythmPitch } from '../rhythm';
import { readPitch } from './reading';

export interface StaffBandDragOptions {
  /** The source and its evaluation must come from the same revision. */
  getSource: () => {
    source: string;
    pattern: Pattern;
    locations: ReadonlyArray<readonly [number, number]>;
  } | undefined;
  noteLabel: (measure: number, beat: number, pitch: string) => string;
  onChange: (source: string, edit: StaffBandNoteEdit) => void;
}

export interface StaffBandNoteEdit {
  measure: number;
  onset: number;
  range: readonly [number, number];
}

interface DragMeasure {
  art: HTMLElement;
  svg: SVGSVGElement;
  width: number;
  height: number;
  stepHeight: number;
}

interface DragNote {
  pitch: WrittenPitch;
  onset: number;
  heads: { x: number; y: number; element: SVGElement }[];
}

interface Gesture {
  button: HTMLButtonElement;
  pointerId: number;
  measure: number;
  onset: number;
  origin: RhythmPitch;
  engravedPitch: RhythmPitch;
  y: number;
  stepHeight: number;
  stepHeightInSvg: number;
  preview: SVGGElement;
}

function readEdit(options: StaffBandDragOptions, measure: number, onset: number) {
  const snapshot = options.getSource();
  if (!snapshot) return;
  const { source, pattern, locations } = snapshot;
  const event = pattern.queryArc(measure, measure + 1).find(hap =>
    hap.hasOnset() && Math.abs(Number(hap.whole.begin) - measure - onset) < 1e-8,
  );
  const pitch = readPitch(event?.value)?.written;
  if (!pitch) return;
  const token = writtenPitchToken(pitch);
  const ranges = locations.filter(([from, to]) => source.slice(from, to) === token
    && event?.context.locations?.some(({ start, end }) => start === from && end === to));
  if (ranges.length === 1) return { source, pitch, note: { measure, onset, range: ranges[0] } };
}

function ghostHead({ x, y, element }: DragNote['heads'][number]) {
  const preview = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const outline = document.createElementNS(preview.namespaceURI, 'ellipse');
  outline.setAttribute('cx', String(x));
  outline.setAttribute('cy', String(y));
  outline.setAttribute('rx', '12');
  outline.setAttribute('ry', '9');
  const head = element.cloneNode(true) as SVGElement;
  head.removeAttribute('id');
  head.removeAttribute('class');
  head.removeAttribute('data-sounding');
  preview.classList.add('staff-band-drag-preview');
  preview.append(outline, head);
  return preview;
}

export function createStaffBandDrag(
  viewport: HTMLElement,
  feedback: HTMLElement,
  language: string,
  options: StaffBandDragOptions,
) {
  const handlers = new AbortController();
  const listenerOptions = { signal: handlers.signal };
  let gesture: Gesture | undefined;

  function cancel() {
    const current = gesture;
    gesture = undefined;
    if (current) {
      current.preview.remove();
      current.button.removeAttribute('data-dragging');
      if (viewport.hasPointerCapture(current.pointerId)) {
        viewport.releasePointerCapture(current.pointerId);
      }
    }
    feedback.textContent = '';
  }

  function inside(event: PointerEvent) {
    const { left, right, top, bottom } = viewport.getBoundingClientRect();
    return event.clientX >= left && event.clientX < right && event.clientY >= top && event.clientY < bottom;
  }

  function commit(edit: NonNullable<ReturnType<typeof readEdit>>, pitch: RhythmPitch) {
    const changed = rewriteDraggedNote(edit.source, edit.note.range, edit.pitch, pitch);
    if (changed !== edit.source) options.onChange(changed, edit.note);
  }

  function active(event: PointerEvent) {
    return gesture?.pointerId === event.pointerId ? gesture : undefined;
  }

  function targetPitch(event: PointerEvent, current: Gesture) {
    return snapDraggedPitch(current.origin, event.clientY - current.y, current.stepHeight);
  }

  function showPitch(current: Gesture, pitch: RhythmPitch) {
    const steps = cMajorPitches.indexOf(current.engravedPitch) - cMajorPitches.indexOf(pitch);
    current.preview.setAttribute('transform', `translate(0 ${steps * current.stepHeightInSvg})`);
    const name = pitchName(pitch, language);
    if (feedback.textContent !== name) feedback.textContent = name;
  }

  viewport.addEventListener('pointermove', event => {
    const current = active(event);
    if (!current) return;
    if (!inside(event) || !viewport.contains(current.button)) {
      cancel();
      return;
    }
    const pitch = targetPitch(event, current);
    if (pitch) showPitch(current, pitch);
  }, listenerOptions);

  viewport.addEventListener('pointerup', event => {
    const current = active(event);
    if (!current) return;
    const pitch = inside(event) && viewport.contains(current.button) ? targetPitch(event, current) : undefined;
    cancel();
    if (pitch && pitch !== current.origin) {
      const edit = readEdit(options, current.measure, current.onset);
      if (edit && writtenPitchToken(edit.pitch) === current.origin.token) commit(edit, pitch);
    }
  }, listenerOptions);

  function interrupt(event: PointerEvent) {
    if (active(event)) cancel();
  }
  viewport.addEventListener('pointercancel', interrupt, listenerOptions);
  viewport.addEventListener('lostpointercapture', interrupt, listenerOptions);

  function addNote(measure: number, geometry: DragMeasure, note: DragNote) {
    const engravedPitch = snapDraggedPitch(note.pitch, 0, geometry.stepHeight);
    if (!engravedPitch) return;
    const head = note.heads[0];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'staff-band-note staff-band-drag-note';
    button.dataset.notePosition = `${measure}:${note.onset}`;
    button.style.setProperty('--drag-note-x', `${head.x / geometry.width * 100}%`);
    button.style.setProperty('--drag-note-y', `${head.y / geometry.height * 100}%`);
    button.setAttribute('aria-label', options.noteLabel(measure + 1, note.onset * beatsPerMeasure + 1, pitchName(engravedPitch, language)));
    button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');

    if (gesture?.measure === measure && gesture.onset === note.onset) {
      gesture.button = button;
      geometry.svg.append(gesture.preview);
      button.setAttribute('data-dragging', '');
    }

    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      const scale = geometry.svg.getBoundingClientRect().height / geometry.height;
      const edit = readEdit(options, measure, note.onset);
      const origin = edit && snapDraggedPitch(edit.pitch, 0, geometry.stepHeight);
      if (!scale || !origin) return;
      event.preventDefault();
      button.focus({ preventScroll: true });
      // The note button can be re-engraved on an audible boundary while the gesture is active.
      viewport.setPointerCapture(event.pointerId);
      const preview = ghostHead(head);
      geometry.svg.append(preview);
      button.setAttribute('data-dragging', '');
      gesture = {
        button, pointerId: event.pointerId, measure, onset: note.onset, origin, engravedPitch,
        y: event.clientY, stepHeight: geometry.stepHeight * scale, stepHeightInSvg: geometry.stepHeight, preview,
      };
      showPitch(gesture, origin);
    });
    button.addEventListener('keydown', event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      if (gesture) return;
      const edit = readEdit(options, measure, note.onset);
      if (!edit) return;
      const pitch = snapDraggedPitch(edit.pitch, event.key === 'ArrowUp' ? -1 : 1, 1);
      if (pitch) {
        commit(edit, pitch);
        feedback.textContent = pitchName(pitch, language);
      }
    });
    geometry.art.append(button);
  }

  function disconnect() {
    cancel();
    handlers.abort();
  }

  return { addNote, cancel, disconnect };
}
