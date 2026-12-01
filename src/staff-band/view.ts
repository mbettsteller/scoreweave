import type { Pattern } from '@strudel/core';
import { Formatter, Renderer, Stave, StaveNote } from 'vexflow/bravura';
import { pitchName } from '../naming';
import { readStaffBandMeasure, type StaffBandMeasure } from './reading';
import './style.css';

interface StaffBandLabels {
  name: string;
  measure: (number: number, items: string[]) => string;
  quarterNote: (name: string) => string;
  quarterRest: string;
}

interface StaffBandOptions {
  language: string;
  labels: StaffBandLabels;
  measureCount: number;
}

function engraveMeasure(measure: StaffBandMeasure, { labels, language }: StaffBandOptions) {
  const element = document.createElement('div');
  element.className = 'staff-band-measure';
  element.setAttribute('role', 'group');
  const names = measure.items.map(item => item.kind === 'note'
    ? labels.quarterNote(pitchName(item.pitch, language))
    : labels.quarterRest);
  element.setAttribute('aria-label', labels.measure(measure.cycle + 1, names));

  const width = 232;
  const height = 100;
  const renderer = new Renderer(element, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const context = renderer.getContext();
  context.setFillStyle('currentColor').setStrokeStyle('currentColor');
  const stave = new Stave(4, -10, width - 8).addClef(measure.clef);
  if (measure.cycle === 0) stave.addTimeSignature('4/4');
  stave.setContext(context).draw();
  const notes = measure.items.map(item => new StaveNote({
    clef: measure.clef,
    keys: [item.kind === 'note' ? `${item.pitch.step.toLowerCase()}/${item.pitch.octave}` : 'b/4'],
    duration: item.kind === 'note' ? 'q' : 'qr',
    autoStem: true,
  }));
  Formatter.FormatAndDraw(context, stave, notes);
  const svg = element.querySelector('svg')!;
  element.style.removeProperty('width');
  svg.style.removeProperty('width');
  svg.style.removeProperty('height');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  return element;
}

export function drawStaffBand(container: HTMLElement, pattern: Pattern, options: StaffBandOptions) {
  container.classList.add('staff-band');
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', options.labels.name);
  container.replaceChildren();

  for (let cycle = 0; cycle < options.measureCount; cycle++) {
    const measure = readStaffBandMeasure(pattern, cycle);
    if (measure) container.append(engraveMeasure(measure, options));
  }
}
