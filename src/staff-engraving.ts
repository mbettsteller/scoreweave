import { Renderer, type RenderContext, type Stave } from 'vexflow/bravura';

export function createStaffCanvas(container: HTMLDivElement, width: number, height: number) {
  container.replaceChildren();
  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const svg = container.querySelector('svg')!;
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('loom-staff');
  const context = renderer.getContext().setFillStyle('currentColor').setStrokeStyle('currentColor');
  return { context, svg };
}

export function drawLoomStave(stave: Stave, context: RenderContext, left = true, right = true) {
  stave.setDefaultLedgerLineStyle({ strokeStyle: 'var(--thread-melody)', lineWidth: 2 });
  stave.setContext(context).draw();

  const top = stave.getYForDrawnLine(0);
  const bottom = stave.getYForDrawnLine(4);
  const edges = [];
  if (left) edges.push(stave.getX() - 2);
  if (right) edges.push(stave.getX() + stave.getWidth() + 2);
  if (!edges.length) return;
  const beams = context.openGroup();
  beams.classList.add('loom-staff-beams');
  for (const x of edges) {
    const beam = document.createElementNS(beams.namespaceURI, 'path');
    beam.setAttribute('d', `M${x},${top - 5} V${bottom + 5}`);
    beam.classList.add('loom-staff-beam');
    beams.append(beam);
    for (let line = 0; line < 5; line++) {
      const peg = document.createElementNS(beams.namespaceURI, 'circle');
      peg.setAttribute('cx', String(x));
      peg.setAttribute('cy', String(stave.getYForDrawnLine(line)));
      peg.setAttribute('r', '1.5');
      peg.classList.add('loom-staff-peg');
      beams.append(peg);
    }
  }
  context.closeGroup();
}

export function createSoundingKnot(x: number, y: number) {
  const knot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  knot.classList.add('loom-staff-knot');
  knot.setAttribute('cx', String(x));
  knot.setAttribute('cy', String(y));
  knot.setAttribute('r', '8');
  return knot;
}
