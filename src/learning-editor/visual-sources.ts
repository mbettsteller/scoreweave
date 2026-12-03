import { Pattern, type Hap } from '@strudel/core';
import { getWidgetID, registerWidgetType, type Widget } from '@strudel/transpiler';

const inlineKinds = ['scope', 'spiral', 'pitchwheel', 'spectrum', 'print'] as const;
const fullKinds = ['pianoroll', 'punchcard', 'wordfall', 'fscope', 'tscope', ...inlineKinds] as const;
export type VisualKind = typeof fullKinds[number];
export function visualAnalysisDomain(kind: VisualKind) {
  if (kind === 'scope' || kind === 'tscope') return 'time';
  if (kind === 'spectrum' || kind === 'fscope') return 'frequency';
}
export const visualMethodNames = [...fullKinds, ...inlineKinds.map(kind => `_${kind}`), '_punchcard', 'markcss'];
for (const kind of [...inlineKinds, 'punchcard']) registerWidgetType(`_${kind}`);

export type HighlightedLocation = { start: number; end: number; style?: string };

type CodeStyleContext = Hap['context'] & { scoreweaveCodeStyle?: string };

export function highlightedLocations({ context }: Hap): readonly HighlightedLocation[] {
  const { locations = [], scoreweaveCodeStyle } = context as CodeStyleContext;
  if (!scoreweaveCodeStyle) return locations;
  return locations.map(location => ({ ...location, style: scoreweaveCodeStyle }));
}

function markCode(pattern: Pattern, style: unknown) {
  if (typeof style !== 'string') return pattern;
  // Code decoration belongs to the event's visual context and does not change its sound controls.
  const contextual = pattern as Pattern & { withContext(update: (context: CodeStyleContext) => CodeStyleContext): Pattern };
  return contextual.withContext(context => ({ ...context, scoreweaveCodeStyle: style }));
}

export type VisualSource = {
  id: string;
  kind: VisualKind;
  inline: boolean;
  pattern: Pattern;
  to: number;
  options: Record<string, unknown>;
  analysisId?: string;
};

export function collectLearningVisuals(widgets: readonly Widget[], position: (id: string) => { to: number; statement?: number }) {
  const inlinePositions = new Map(widgets.filter(widget => widget.type.startsWith('_'))
    .map(widget => [getWidgetID(widget), widget.to]));
  const visuals = new Map<string, VisualSource>();
  let fullCount = 0;

  function capture(kind: VisualKind, inline: boolean, pattern: Pattern, id: unknown, argument: unknown) {
    if (typeof id !== 'string' || (inline && !inlinePositions.has(id))) return pattern;
    const { to, statement } = position(id);
    const options: Record<string, unknown> = argument && typeof argument === 'object' ? { ...argument } : {};
    const analysisId = visualAnalysisDomain(kind) ? `scoreweave-visual-${statement ?? 'piece'}` : undefined;
    const result = analysisId ? pattern.analyze(analysisId) : pattern;
    visuals.set(id, { kind, id, inline, pattern: result, to: inlinePositions.get(id) ?? to, options, analysisId });
    return result;
  }

  const full = (kind: VisualKind, pattern: Pattern, options?: unknown) =>
    capture(kind, false, pattern, `full-visual-${fullCount++}`, options);
  const methods: Record<string, (pattern: Pattern, ...args: unknown[]) => Pattern> = { markcss: markCode };
  for (const kind of fullKinds) methods[kind] = (pattern, options) => full(kind, pattern, options);
  for (const kind of inlineKinds) methods[`_${kind}`] = (pattern, id, options) => capture(kind, true, pattern, id, options);

  return {
    methods, visuals,
    // The exported pianoroll function also supports all(pianoroll) and pianoroll(options)(pattern).
    pianoroll(argument: unknown) {
      return argument instanceof Pattern ? full('pianoroll', argument) : (pattern: Pattern) => full('pianoroll', pattern, argument);
    },
  };
}
