import { isolateHistory } from '@codemirror/commands';
import { StateEffect, StateField, Transaction, type Annotation, type EditorState, type Line, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { en } from '../locales/en';
import { parseLine, type NumberField } from './line-vocabulary';
import { sliderCode, sliderRange } from './number-roles';
import './sliders.css';

type Labels = typeof en.learningEditor.blocks;
type ActiveSlider = { widget: SliderWidget; from: number; to: number };

const setSlider = StateEffect.define<ActiveSlider | undefined>();
const numberMark = Decoration.mark({ class: 'learning-code-number' });
const activeSlider = StateField.define<ActiveSlider | undefined>({
  create: () => undefined,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(setSlider)) return effect.value;
    return transaction.docChanged ? undefined : value;
  },
  provide: field => EditorView.decorations.compute([field], state => {
    const active = state.field(field);
    if (!active) return Decoration.none;
    // Keep the slider before the Staff Band or drum strip at the same line end.
    const decoration = Decoration.widget({ widget: active.widget, block: true, side: 0.5 });
    return Decoration.set([decoration.range(state.doc.lineAt(active.from).to)]);
  }),
});

class SliderWidget extends WidgetType {
  constructor(readonly field: NumberField, readonly labels: Labels) { super(); }

  eq(other: SliderWidget) { return this === other; }

  toDOM(view: EditorView) {
    const control = document.createElement('div');
    control.className = 'learning-number-slider';
    const name = this.labels.numbers[this.field.role];
    const label = document.createElement('span');
    label.textContent = name;
    const value = document.createElement('span');
    value.className = 'learning-slider-value';
    value.textContent = String(this.field.value);
    const input = document.createElement('input');
    const { min, max, step } = sliderRange(this.field);
    input.type = 'range';
    input.setAttribute('aria-label', name);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(this.field.value);
    input.setAttribute('aria-valuetext', value.textContent);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', this.labels.close);
    const dismiss = () => view.dispatch({ effects: setSlider.of(undefined) });
    close.addEventListener('click', dismiss);
    control.addEventListener('keydown', event => {
      if (event.key === 'Escape') dismiss();
    });
    let drag: { time: number; changed: boolean } | undefined;
    input.addEventListener('pointerdown', event => {
      if (event.button === 0) drag = { time: Date.now(), changed: false };
    });
    function endDrag() {
      if (drag?.changed) view.dispatch({ annotations: isolateHistory.of('after') });
      drag = undefined;
    }
    input.addEventListener('change', endDrag);
    input.addEventListener('pointercancel', endDrag);
    input.addEventListener('keydown', endDrag);
    input.addEventListener('input', () => {
      const current = view.state.field(activeSlider);
      if (current?.widget !== this) return;
      value.textContent = input.value;
      input.setAttribute('aria-valuetext', input.value);
      const insert = sliderCode(this.field, input.value);
      if (view.state.sliceDoc(current.from, current.to) === insert) return;

      // A slow drag stays one history event while each value reaches the live evaluator.
      const annotations: Annotation<unknown>[] = drag ? [Transaction.time.of(drag.time)] : [isolateHistory.of('full')];
      if (drag && !drag.changed) annotations.push(isolateHistory.of('before'));
      if (drag) drag.changed = true;
      view.dispatch({
        changes: { from: current.from, to: current.to, insert },
        effects: setSlider.of({ ...current, to: current.from + insert.length }),
        annotations,
      });
    });
    control.append(label, value, input, close);
    requestAnimationFrame(() => {
      if (!control.isConnected) return;
      input.focus({ preventScroll: true });
      control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return control;
  }
}

function numberAtCaret(state: EditorState) {
  const { empty, head } = state.selection.main;
  if (!empty) return;
  const line = state.doc.lineAt(head);
  const local = head - line.from;
  const field = parseLine(line.text)?.numbers.find(number => number.from <= local && local <= number.to);
  if (field) return { line, field };
}

function tappedNumber(event: Event, view: EditorView) {
  if (view.hasFocus && matchMedia('(max-width: 680px)').matches) return;
  return event.target instanceof Element ? event.target.closest('.learning-code-number') : undefined;
}

export function setupNumberSliders(labels: Labels, showSymbol: (available: boolean) => void) {
  function open(view: EditorView, line: Line, field: NumberField) {
    view.contentDOM.blur();
    const widget = new SliderWidget(field, labels);
    const from = line.from + field.from;
    view.dispatch({
      effects: setSlider.of({ widget, from, to: line.from + field.to }),
      selection: { anchor: from },
    });
  }

  function openMarker(view: EditorView, target: Element) {
    const position = view.posAtDOM(target);
    const line = view.state.doc.lineAt(position);
    const local = position - line.from;
    const field = parseLine(line.text)?.numbers.find(number => number.from <= local && local < number.to);
    if (!field) return false;
    open(view, line, field);
    return true;
  }

  return {
    open,
    openAtCaret(view: EditorView) {
      const target = numberAtCaret(view.state);
      if (target) open(view, target.line, target.field);
    },
    extensions: [
      activeSlider,
      EditorView.focusChangeEffect.of((state, focusing) => focusing && state.field(activeSlider) ? setSlider.of(undefined) : null),
      EditorView.updateListener.of(update => {
        if (update.focusChanged || update.selectionSet || update.docChanged) {
          showSymbol(update.view.hasFocus && Boolean(numberAtCaret(update.state)));
        }
      }),
      EditorView.decorations.compute(['doc'], ({ doc }) => {
        const marks: Range<Decoration>[] = [];
        for (let index = 1; index <= doc.lines; index++) {
          const line = doc.line(index);
          for (const field of parseLine(line.text)?.numbers ?? []) {
            marks.push(numberMark.range(line.from + field.from, line.from + field.to));
          }
        }
        return Decoration.set(marks);
      }),
      EditorView.domEventHandlers({
        pointerdown(event, view) {
          if (event.button !== 0 || !tappedNumber(event, view)) return false;
          event.preventDefault();
          return true;
        },
        touchend(event, view) {
          const target = tappedNumber(event, view);
          const touch = event.changedTouches[0];
          if (!target || !touch || event.touches.length ||
              !target.contains(view.dom.ownerDocument.elementFromPoint(touch.clientX, touch.clientY))) return false;
          event.preventDefault();
          return openMarker(view, target);
        },
        click(event, view) {
          const target = event.button === 0 && tappedNumber(event, view);
          return target ? openMarker(view, target) : false;
        },
      }),
    ],
  };
}
