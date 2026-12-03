import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Annotation, StateEffect, StateField, Transaction, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import type { LiveSlider } from './slider-sources';

export const liveSliderEdit = Annotation.define<string>();
const setLiveSliders = StateEffect.define<readonly PositionedSlider[]>();
const liveSliders = StateField.define<readonly PositionedSlider[]>({
  create: () => [],
  update(current, transaction) {
    const replacement = transaction.effects.find(effect => effect.is(setLiveSliders));
    if (replacement?.is(setLiveSliders)) return replacement.value;
    if (!transaction.docChanged) return current;
    const edited = transaction.annotation(liveSliderEdit);
    return current.flatMap(slider => {
      const keepEdit = slider.widget.source.id === edited;
      if (!keepEdit && transaction.changes.touchesRange(slider.from, slider.to)) return [];
      return [{
        ...slider,
        from: transaction.changes.mapPos(slider.from, keepEdit ? -1 : 1),
        to: transaction.changes.mapPos(slider.to, keepEdit ? 1 : -1),
      }];
    });
  },
});

type PositionedSlider = { from: number; to: number; widget: SliderWidget };
const widgetName = StateField.define<string>({ create: () => 'Slider', update: label => label });

function sliderTarget(state: EditorState, start: SyntaxNode): string {
  for (let node: SyntaxNode | null = start; node?.parent; node = node.parent) {
    if (node.parent.name === 'VariableDeclaration') {
      const equals = node.prevSibling;
      const binding = equals?.name === 'Equals' ? equals.prevSibling : null;
      if (binding?.name === 'VariableDefinition') return state.sliceDoc(binding.from, binding.to);
    }
    if (node.name !== 'ArgList' || node.parent.name !== 'CallExpression') continue;
    const callee = node.prevSibling;
    const target = callee?.name === 'MemberExpression'
      ? callee.getChild('PropertyName') ?? callee.getChild('[')?.nextSibling
      : callee;
    if (target?.name === 'String') return state.sliceDoc(target.from + 1, target.to - 1);
    if (target?.name !== 'VariableName' && target?.name !== 'PropertyName') continue;
    const name = state.sliceDoc(target.from, target.to);
    if (name !== 'slider') return name;
  }
  return '';
}

function positionSliders(state: EditorState, sliders: readonly LiveSlider[]): PositionedSlider[] {
  if (!sliders.length) return [];
  const tree = ensureSyntaxTree(state, state.doc.length, 25) ?? syntaxTree(state);
  const counts = new Map<string, number>();
  const named = [...sliders].sort((a, b) => a.from - b.from).map(source => {
    const target = sliderTarget(state, tree.resolveInner(source.from, 1));
    const number = (counts.get(target) ?? 0) + 1;
    counts.set(target, number);
    return { source, target, number };
  });
  return named.map(({ source, target, number }) => {
    const name = target ? (counts.get(target) === 1 ? target : `${target} ${number}`) : String(number);
    return { from: source.from, to: source.to, widget: new SliderWidget(source, name) };
  });
}

class SliderWidget extends WidgetType {
  constructor(readonly source: LiveSlider, readonly targetName: string) { super(); }

  eq(other: SliderWidget) { return this === other; }

  toDOM(view: EditorView) {
    const container = document.createElement('span');
    container.className = 'learning-live-slider';
    const input = document.createElement('input');
    input.type = 'range';
    input.setAttribute('aria-label', `${view.state.field(widgetName)} (${this.targetName})`);
    input.min = String(this.source.min);
    input.max = String(this.source.max);
    input.step = String(this.source.step);
    input.value = String(this.source.value);
    input.setAttribute('aria-valuetext', String(this.source.value));
    container.append(input);

    let drag: { time: number; changed: boolean } | undefined;
    input.addEventListener('pointerdown', event => {
      if (event.button === 0) drag = { time: Date.now(), changed: false };
    });
    const endDrag = () => {
      if (drag?.changed) view.dispatch({ annotations: isolateHistory.of('after') });
      drag = undefined;
    };
    input.addEventListener('change', endDrag);
    input.addEventListener('pointercancel', endDrag);
    input.addEventListener('keydown', endDrag);
    input.addEventListener('input', () => {
      const current = view.state.field(liveSliders).find(item => item.widget === this);
      if (!current) return;
      const value = input.value;
      this.source.value = Number(value);
      input.setAttribute('aria-valuetext', value);
      if (view.state.sliceDoc(current.from, current.to) === value) return;
      const annotations: Annotation<unknown>[] = drag ? [Transaction.time.of(drag.time)] : [isolateHistory.of('full')];
      if (drag && !drag.changed) annotations.push(isolateHistory.of('before'));
      if (drag) drag.changed = true;
      view.dispatch({
        changes: { from: current.from, to: current.to, insert: value },
        annotations: [...annotations, liveSliderEdit.of(this.source.id)],
      });
    });
    return container;
  }
}

export function liveSliderExtensions(label: string) {
  return [
    widgetName.init(() => label), liveSliders,
    EditorView.decorations.compute([liveSliders], state => {
      const decorations: Range<Decoration>[] = state.field(liveSliders).map(({ from, widget }) =>
        Decoration.widget({ widget, side: -1 }).range(from));
      return Decoration.set(decorations, true);
    }),
  ];
}

export function showLiveSliders(view: EditorView, sliders: readonly LiveSlider[]) {
  view.dispatch({ effects: setLiveSliders.of(positionSliders(view.state, sliders)) });
}
