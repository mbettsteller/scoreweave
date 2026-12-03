import { Pattern, type Hap } from '@strudel/core';
import { readAudibleVisualAnalysis } from './visual-analysis';
import type { VisualSource } from './visual-sources';
import './visual-view.css';

type Paint = (haps: Hap[], cycle: number) => void;
type DrawWindow = { lookbehind?: number; lookahead?: number };
const frameStep = 1 / 8;
const eventLimit = 512;
const epsilon = 1e-8;

function events(pattern: Pattern, start: number, end: number, cps: number) {
  const haps: Hap[] = [];
  try {
    for (let from = start; from < end && haps.length < eventLimit; from += frameStep) {
      for (const hap of pattern.queryArc(from, Math.min(end, from + frameStep), { _cps: cps })) {
        if (!hap.whole || (from !== start && !hap.hasOnset())) continue;
        haps.push(hap);
        if (haps.length === eventLimit) break;
      }
    }
  } catch {
    // A view can encounter an invalid event outside the initial evaluation window.
  }
  return haps;
}

function size(value: unknown, fallback: number, limit: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(limit, Math.max(32, value))) : fallback;
}

// The pinned renderers normally register their own animation loops. Capture their paint
// callbacks here so only the editor's output clock advances them.
function preparePainter(
  source: VisualSource, ctx: CanvasRenderingContext2D | undefined, log: HTMLElement | undefined, diameter: number,
  analysisData?: () => Float32Array | undefined,
) {
  let paint: Paint | undefined;
  let lookbehind = 2;
  let lookahead = 2;
  const receiver = {
    draw(callback: Paint, window: DrawWindow = {}) {
      paint = callback;
      lookbehind = Math.min(4, Math.abs(window.lookbehind ?? 0));
      lookahead = Math.min(4, Math.abs(window.lookahead ?? 0));
      return receiver;
    },
    onPaint(callback: (ctx: CanvasRenderingContext2D, cycle: number, haps: Hap[], drawTime: [number, number]) => void) {
      if (ctx) paint = (haps, cycle) => callback(ctx, cycle, haps, [-lookbehind, lookahead]);
      return receiver;
    },
    analyze() { return receiver; },
    tag() { return receiver; },
    punchcard(options: unknown) {
      Reflect.apply(Reflect.get(Pattern.prototype, 'punchcard'), receiver, [options]);
      return receiver;
    },
  };
  const options: Record<string, unknown> = { ...source.options, ctx, el: log, id: source.analysisId ?? source.id, analysisData };
  if (source.kind === 'scope' || source.kind === 'tscope') {
    Object.assign(options, { pos: source.options.pos ?? 0.5, scale: source.options.scale ?? 1 });
  }
  if (source.kind === 'spiral') Object.assign(options, { size: diameter / 5 });
  if (source.kind === 'print') {
    const lineLimit = typeof options.maxLines === 'number' && Number.isFinite(options.maxLines)
      ? Math.min(500, Math.max(1, Math.floor(options.maxLines))) : 500;
    Object.assign(options, { maxLines: lineLimit });
  }
  try {
    Reflect.apply(Reflect.get(Pattern.prototype, source.kind), receiver, [options]);
  } catch {
    // Invalid visual options leave an empty view without affecting playback.
  }
  return { paint, lookbehind, lookahead };
}

export function drawLearningVisual(element: HTMLElement, source: VisualSource, label: string) {
  element.className = 'learning-visual';
  element.dataset.visual = source.kind;
  const isPrint = source.kind === 'print';
  element.setAttribute('role', isPrint ? 'log' : 'img');
  element.setAttribute('aria-label', label);
  const surface = isPrint ? document.createElement('div') : document.createElement('canvas');
  const square = source.kind === 'spiral' || source.kind === 'pitchwheel';
  const squareSize = source.kind === 'spiral' ? 275 : 200;
  const width = size(source.options.width ?? (square ? source.options.size : undefined), square ? squareSize : 640, 960);
  const height = size(source.options.height ?? (square ? source.options.size : undefined),
    square ? squareSize : source.inline ? 96 : 180, 400);
  surface.style.maxWidth = `${width}px`;
  surface.style.height = `${height}px`;
  element.append(surface);

  const canvas = surface instanceof HTMLCanvasElement ? surface : undefined;
  const ctx = canvas?.getContext('2d', { willReadFrequently: source.kind === 'spectrum' }) ?? undefined;
  let analysisFrame: Float32Array | undefined;
  const { paint, lookbehind, lookahead } = preparePainter(
    source, ctx, isPrint ? surface : undefined, Math.min(width, height),
    source.analysisId ? () => analysisFrame : undefined,
  );
  // Upstream event painters filter haps by their drawing ID.
  const pattern = source.pattern.tag(source.analysisId ?? source.id);
  let lastCycle: number | undefined;
  let lastCps = 1;
  let windowStart = -1;
  let haps: Hap[] = [];

  function draw(cycle?: number, cps = lastCps, force = false) {
    if (!paint) return;
    const previous = lastCycle;
    lastCycle = cycle;
    lastCps = cps;
    try {
      if (isPrint) {
        if (cycle === undefined || cycle === previous) return;
        const from = Math.max(0, cycle - 4, previous ?? 0);
        const latest = events(pattern, from, cycle + epsilon, cps).filter(hap => hap.hasOnset() &&
          Number(hap.whole.begin) <= cycle + epsilon && (previous === undefined || Number(hap.whole.begin) > previous));
        paint(latest, cycle);
        surface.scrollTop = surface.scrollHeight;
        return;
      }
      if (!canvas || !ctx) return;
      const availableWidth = Math.floor(surface.getBoundingClientRect().width);
      if (availableWidth <= 0) return;
      if (canvas.width !== availableWidth || canvas.height !== height) {
        canvas.width = availableWidth;
        canvas.height = height;
        force = true;
      }
      if (source.analysisId) {
        const nextFrame = cycle === undefined ? undefined : readAudibleVisualAnalysis(source);
        if (!force && nextFrame === analysisFrame) return;
        analysisFrame = nextFrame;
      }
      if (cycle === undefined && previous === undefined && !force && windowStart >= 0) return;
      const time = cycle ?? 0;
      const frame = Math.floor(time / frameStep) * frameStep;
      if (frame !== windowStart) {
        windowStart = frame;
        haps = events(pattern, Math.max(0, frame - lookbehind), frame + lookahead + frameStep, cps);
      }
      paint(haps, time);
    } catch {
      // A malformed visual option must leave the music and other views running.
    }
  }

  const resize = canvas ? new ResizeObserver(() => draw(lastCycle, lastCps, true)) : undefined;
  resize?.observe(surface);
  return { follow: draw, disconnect: () => resize?.disconnect() };
}
