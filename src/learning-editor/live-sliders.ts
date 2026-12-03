import { isolateHistory } from '@codemirror/commands';
import { Annotation, StateEffect, StateField, Transaction, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { LiveSlider } from './slider-sources';

export const liveSliderEdit = Annotation.define<string>();
const setLiveSliders = StateEffect.define<readonly LiveSlider[]>();
const liveSliders = StateField.define<readonly PositionedSlider[]>({
  create: () => [],
  update(current, transaction) {
    const replacement = transaction.effects.find(effect => effect.is(setLiveSliders));
    if (replacement?.is(setLiveSliders)) {
      return replacement.value.map(source => ({ from: source.from, to: source.to, widget: new SliderWidget(source) }));
    }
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

class SliderWidget extends WidgetType {
  constructor(readonly source: LiveSlider) { super(); }

  eq(other: SliderWidget) { return this === other; }

  toDOM(view: EditorView) {
    const container = document.createElement('span');
    container.className = 'learning-live-slider';
    const input = document.createElement('input');
    input.type = 'range';
    input.setAttribute('aria-label', view.state.field(widgetName));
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
  view.dispatch({ effects: setLiveSliders.of(sliders) });
}
