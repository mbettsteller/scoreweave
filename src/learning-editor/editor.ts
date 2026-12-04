import { defaultKeymap, history, historyKeymap, undo, undoDepth } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { ChangeSet, EditorState, MapMode, StateEffect, StateField, type ChangeDesc, type Range, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, drawSelection, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { portableStrudelCode } from '../staff-band/portable-code';
import type { EditorDiagnostic } from './diagnostics';
import { liveSliderEdit } from './live-sliders';
import type { HighlightedLocation } from './visual-sources';

type Location = { start: number; end: number };
export type CodeLocations = Map<string, Location>;
const locationKey = (start: number, end: number) => `${start}:${end}`;

function mapLocations(locations: CodeLocations, changes: ChangeDesc) {
  for (const [id, { start, end }] of locations) {
    locations.set(id, { start: changes.mapPos(start, 1), end: changes.mapPos(end, -1) });
  }
}

function mapTypingLocations(locations: CodeLocations, source: string, displayed: string) {
  if (source === displayed) return;
  let from = 0;
  while (from < source.length && from < displayed.length && source[from] === displayed[from]) from++;
  let to = source.length;
  let end = displayed.length;
  while (to > from && end > from && source[to - 1] === displayed[end - 1]) {
    to--;
    end--;
  }
  mapLocations(locations, ChangeSet.of({ from, to, insert: displayed.slice(from, end) }, source.length));
}

const toneStyle = HighlightStyle.define([
  { tag: [tags.string, tags.number], color: 'var(--saffron-on-ink)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--teal-on-ink)' },
  { tag: [tags.labelName, tags.special(tags.variableName)], color: 'var(--magenta-on-ink)' },
  { tag: [tags.punctuation, tags.operator], color: 'var(--code-punctuation)' },
  { tag: tags.comment, color: 'var(--code-punctuation)', fontStyle: 'italic' },
]);

const setInlineBands = StateEffect.define<DecorationSet>();
const setPlaying = StateEffect.define<DecorationSet>();
const setDiagnostic = StateEffect.define<DecorationSet>();

function decorations(effect: typeof setPlaying) {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(value, transaction) {
      for (const change of transaction.effects) if (change.is(effect)) return change.value;
      if (!transaction.docChanged) return value;
      if (effect !== setInlineBands) return value.map(transaction.changes);
      const widgets: Range<Decoration>[] = [];
      const oldDoc = transaction.startState.doc;
      const next = transaction.newDoc;
      value.between(0, oldDoc.length, (from, _to, mark) => {
        const mapped = transaction.changes.mapPos(from, -1, MapMode.TrackBefore);
        const previousLine = oldDoc.lineAt(from).number;
        const line = mapped === null ? next.line(Math.min(previousLine, next.lines)) : next.lineAt(mapped);
        widgets.push(mark.range(line.to));
      });
      return Decoration.set(widgets, true);
    },
    provide: field => EditorView.decorations.from(field),
  });
}

class StaffWidget extends WidgetType {
  constructor(readonly element: HTMLElement) { super(); }
  eq(other: StaffWidget) { return this.element === other.element; }
  toDOM() { return this.element; }
  get estimatedHeight() { return 124; }
}

const sounding = Decoration.mark({ class: 'learning-code-sounding' });

class ChainWrapPoint extends WidgetType {
  toDOM() { return document.createElement('wbr'); }
}

const chainWrapPoint = Decoration.widget({ widget: new ChainWrapPoint(), side: -1 });
const chainWrapping = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) { this.decorations = this.wrapPoints(view); }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = this.wrapPoints(update.view);
    }
  }

  private wrapPoints(view: EditorView) {
    const points: Range<Decoration>[] = [];
    const tree = syntaxTree(view.state);
    for (const range of view.visibleRanges) {
      tree.iterate({
        ...range,
        enter(node) {
          if (node.name === '.' && node.node.parent?.name === 'MemberExpression') points.push(chainWrapPoint.range(node.from));
        },
      });
    }
    return Decoration.set(points);
  }
}, { decorations: plugin => plugin.decorations });

export function createReadOnlyCodeEditor(parent: HTMLElement, doc: string, label: string, extensions: Extension = []) {
  const none = () => { /* A read-only editor reports nothing. */ };
  return createCodeEditor(parent, doc, label, none, none, none, [
    extensions, EditorState.readOnly.of(true), EditorView.editable.of(false),
  ]);
}

export function createCodeEditor(
  parent: HTMLElement,
  doc: string,
  label: string,
  onChange: (source: string, fromLiveSlider: boolean) => void,
  onFocus: (focused: boolean) => void,
  onUndoChanged: (available: boolean) => void,
  extensions: Extension = [],
) {
  const sources = new Set<CodeLocations>();
  let highlighted: string | undefined;
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        extensions,
        history(),
        drawSelection(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        javascript(),
        syntaxHighlighting(toneStyle),
        EditorView.lineWrapping,
        chainWrapping,
        decorations(setInlineBands),
        decorations(setPlaying),
        decorations(setDiagnostic),
        EditorView.contentAttributes.of({
          'aria-label': label,
          'aria-describedby': 'learning-editor-diagnostic',
        }),
        EditorView.clipboardOutputFilter.of(text => portableStrudelCode(text)),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            highlighted = undefined;
            for (const locations of sources) mapLocations(locations, update.changes);
            const fromLiveSlider = update.transactions.every(transaction =>
              !transaction.docChanged || transaction.annotation(liveSliderEdit) !== undefined);
            onChange(update.state.doc.toString(), fromLiveSlider);
            onUndoChanged(undoDepth(update.state) > 0);
          }
          if (update.focusChanged) onFocus(update.view.hasFocus);
        }),
      ],
    }),
  });

  function captureLocations(
    ranges: readonly [number, number][],
    widgets: readonly { id: string; to: number }[],
    sourceBeforeTyping?: string,
  ): CodeLocations {
    const locations = new Map(ranges.map(([start, end]) => [locationKey(start, end), { start, end }]));
    for (const { id, to } of widgets) locations.set(id, { start: to, end: to });
    if (sourceBeforeTyping !== undefined) mapTypingLocations(locations, sourceBeforeTyping, view.state.doc.toString());
    sources.add(locations);
    return locations;
  }

  function discardLocations(locations: CodeLocations) {
    sources.delete(locations);
  }

  function showPlaying(source?: CodeLocations, locations: readonly HighlightedLocation[] = []) {
    const marks: Range<Decoration>[] = [];
    const keys: [number, number, string?][] = [];
    for (const { start, end, style } of locations) {
      const match = source?.get(locationKey(start, end));
      if (!match || match.start >= match.end) continue;
      const mark = style ? Decoration.mark({ class: 'learning-code-sounding', attributes: { style } }) : sounding;
      marks.push(mark.range(match.start, match.end));
      keys.push([match.start, match.end, style]);
    }
    const key = JSON.stringify(keys);
    if (key === highlighted) return;
    highlighted = key;
    view.dispatch({ effects: setPlaying.of(Decoration.set(marks, true)) });
  }

  function showBands(bands: readonly { to: number; element: HTMLElement }[]) {
    const widgets = bands.map(({ to, element }) => {
      const lineEnd = view.state.doc.lineAt(to).to;
      return Decoration.widget({ widget: new StaffWidget(element), block: true, side: 1 }).range(lineEnd);
    });
    view.dispatch({ effects: setInlineBands.of(Decoration.set(widgets, true)) });
  }

  function showDiagnostics(issues: readonly EditorDiagnostic[]) {
    const marks = issues.flatMap(({ line, severity, position, end }) => {
      if (!line || line > view.state.doc.lines) return [];
      const ranges = [Decoration.line({ class: `learning-code-${severity}` }).range(view.state.doc.line(line).from)];
      if (position !== undefined && end !== undefined && position < end && end <= view.state.doc.length) {
        ranges.push(Decoration.mark({ class: 'learning-code-diagnostic-word' }).range(position, end));
      }
      return ranges;
    });
    view.dispatch({ effects: setDiagnostic.of(Decoration.set(marks, true)) });
  }

  function insert(text: string) {
    view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.type', scrollIntoView: true });
    view.focus();
  }

  return { view, captureLocations, discardLocations, showPlaying, showBands, showDiagnostics, insert, undo: () => undo(view) };
}
