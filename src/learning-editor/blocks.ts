import { isolateHistory } from '@codemirror/commands';
import { MapMode, RangeSet, StateEffect, StateField, type ChangeSet, type Line, type Text } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, gutter } from '@codemirror/view';
import type { en } from '../locales/en';
import type { LearningEvaluation } from '../staff-band/strudel';
import { guardEvaluation } from './crash-guard';
import { evaluateLearningDraft } from './learning-draft';
import { appendLineChange, blockTemplates, parseLine, roomChange, type LineKind, type NumberField, type TextChange, type TextField } from './line-vocabulary';
import { bassSuggestion, suggestionsForLine, type SuggestionKind } from './suggestions';
import './blocks.css';

type Labels = typeof en.learningEditor.blocks;

const glyphs: Record<LineKind, string> = { melody: '♪', drum: '◉', bass: '∿', raw: '</>' };
const melodyColors = ['melody', 'drum', 'bass', 'lapis'];

function button(label: string, action: () => void) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', action);
  return element;
}

function applyChange(view: EditorView, change: TextChange, line?: Line) {
  const offset = line?.from ?? 0;
  view.dispatch({
    changes: { ...change, from: offset + change.from, to: offset + change.to },
    annotations: isolateHistory.of('full'),
  });
}

export function setupBlocks(
  page: HTMLElement,
  frame: HTMLElement,
  dock: HTMLElement,
  labels: Labels,
  getView: () => EditorView | undefined,
  openSlider: (view: EditorView, line: Line, field: NumberField) => void,
  preview: (result: LearningEvaluation) => void,
  canEvaluate: () => boolean,
) {
  const layout = document.createElement('div');
  layout.className = 'learning-block-layout';
  const explanation = document.createElement('p');
  explanation.className = 'learning-suggestion-explanation';
  explanation.setAttribute('role', 'status');
  frame.before(explanation, layout);
  const panel = document.createElement('aside');
  panel.className = 'learning-block-panel';
  panel.id = 'learning-block-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'region');
  const title = document.createElement('h2');
  title.id = 'learning-block-title';
  title.tabIndex = -1;
  panel.setAttribute('aria-labelledby', title.id);
  layout.append(frame, panel);

  const palette = document.createElement('div');
  palette.className = 'learning-block-palette';
  palette.setAttribute('role', 'toolbar');
  palette.setAttribute('aria-label', labels.palette);
  dock.prepend(palette);
  palette.addEventListener('pointerdown', event => {
    if (event.button === 0 && getView()?.hasFocus && window.matchMedia('(max-width: 680px)').matches) {
      event.preventDefault();
    }
  });

  const selectBlock = StateEffect.define<number | undefined>();
  const selectedLine = StateField.define<number | undefined>({
    create: () => undefined,
    update(position, transaction) {
      for (const effect of transaction.effects) if (effect.is(selectBlock)) return effect.value;
      return position === undefined ? undefined : transaction.changes.mapPos(position, 1, MapMode.TrackDel) ?? undefined;
    },
  });

  type Feedback = { kind: SuggestionKind; marks: RangeSet<Decoration> };
  const showSuggestion = StateEffect.define<Feedback>();
  const suggestionFeedback = StateField.define<Feedback | undefined>({
    create: () => undefined,
    update(feedback, transaction) {
      for (const effect of transaction.effects) if (effect.is(showSuggestion)) return effect.value;
      return transaction.docChanged ? undefined : feedback;
    },
    provide: field => EditorView.decorations.from(field, feedback => feedback?.marks ?? Decoration.none),
  });
  const changedSpot = Decoration.mark({ class: 'learning-suggestion-change' });

  class BlockChip extends GutterMarker {
    constructor(readonly line: number, readonly kind: LineKind, readonly color: string, readonly expanded: boolean) { super(); }
    eq(other: BlockChip) {
      return this.line === other.line && this.kind === other.kind && this.color === other.color && this.expanded === other.expanded;
    }
    toDOM(view: EditorView) {
      const chip = button(glyphs[this.kind], () => {
        view.contentDOM.blur();
        view.dispatch({ effects: selectBlock.of(this.expanded ? undefined : view.state.doc.line(this.line).from) });
        if (!this.expanded) {
          title.focus({ preventScroll: true });
          keepLineVisible();
        }
      });
      chip.dataset.line = String(this.line);
      chip.className = `learning-block-chip learning-thread-${this.color}`;
      chip.setAttribute('aria-label', labels.line(labels[this.kind], this.line));
      chip.setAttribute('aria-controls', panel.id);
      chip.setAttribute('aria-expanded', String(this.expanded));
      return chip;
    }
  }

  function buildChips(doc: Text, selected?: number) {
    const chips = [];
    let melodies = 0;
    for (let index = 1; index <= doc.lines; index++) {
      const line = doc.line(index);
      const block = parseLine(line.text);
      if (!block) continue;
      const color = block.kind === 'melody' ? melodyColors[melodies++ % melodyColors.length] : block.kind;
      chips.push(new BlockChip(index, block.kind, color, selected !== undefined && doc.lineAt(selected).number === index).range(line.from));
    }
    return RangeSet.of(chips);
  }

  const chips = StateField.define({
    create: state => buildChips(state.doc),
    update(value, transaction) {
      if (!transaction.docChanged && !transaction.effects.some(effect => effect.is(selectBlock))) return value;
      return buildChips(transaction.newDoc, transaction.state.field(selectedLine));
    },
  });

  function keepLineVisible() {
    requestAnimationFrame(() => {
      if (panel.hidden || getComputedStyle(panel).position !== 'fixed') return;
      const current = frame.querySelector<HTMLElement>('.learning-block-chip[aria-expanded="true"]');
      const view = getView();
      if (!current || !view) return;
      const line = currentLine(view);
      const { node } = view.domAtPos(line.to);
      const lineElement = (node instanceof Element ? node : node.parentElement)?.closest('.cm-line');
      const lineBottom = lineElement?.getBoundingClientRect().bottom ?? view.coordsAtPos(line.to, -1)?.bottom;
      const bottom = Math.max(current.getBoundingClientRect().bottom, lineBottom ?? 0);
      const overlap = bottom + 8 - panel.getBoundingClientRect().top;
      if (overlap > 0) window.scrollBy(0, overlap);
    });
  }

  function addPatch(label: string, color: string, action: () => void) {
    const patch = button(label, action);
    patch.className = `learning-patch learning-thread-${color}`;
    palette.append(patch);
    return patch;
  }

  function appendLine(view: EditorView, newLine: string) {
    const change = appendLineChange(view.state.doc, newLine);
    view.dispatch({
      changes: change,
      selection: { anchor: change.from + change.insert.length },
      effects: selectBlock.of(undefined),
      annotations: isolateHistory.of('full'),
      scrollIntoView: true,
    });
  }

  for (const kind of ['melody', 'drum'] as const) {
    addPatch(labels[kind], kind, () => {
      const view = getView();
      if (view) appendLine(view, blockTemplates[kind]);
    });
  }

  function currentLine(view: EditorView) {
    return view.state.doc.lineAt(view.state.field(selectedLine) ?? view.state.selection.main.head);
  }

  const effect = addPatch(labels.effect, 'bass', () => {
    const view = getView();
    if (!view) return;
    addRoom(view, currentLine(view));
  });

  addPatch(labels.bass, 'bass', () => {
    const view = getView();
    if (!view || !canEvaluate()) return;
    const result = guardEvaluation(() => {
      const current = evaluateLearningDraft(view.state.doc.toString());
      return current?.ok ? bassSuggestion(current, currentLine(view).number) : undefined;
    });
    if (result) appendLine(view, result);
  });

  function updateEffect(view: EditorView) {
    const block = parseLine(currentLine(view).text);
    effect.disabled = !block || block.kind === 'raw';
  }

  function addRoom(view: EditorView, line: Line) {
    const block = parseLine(line.text);
    if (!block || block.kind === 'raw') return;
    const room = block.numbers.find(field => field.role === 'room');
    if (room) {
      showNumber(view, line, room);
    } else {
      const change = roomChange(block);
      if (change) applyChange(view, change, line);
    }
  }

  function showNumber(view: EditorView, line: Line, field: NumberField) {
    if (!panel.hidden && getComputedStyle(panel).position === 'fixed') {
      view.dispatch({ effects: selectBlock.of(undefined) });
    }
    openSlider(view, line, field);
  }

  function numberButton(view: EditorView, line: Line, field: NumberField) {
    const control = button(`${labels.numbers[field.role]} ${field.value}`, () => showNumber(view, line, field));
    control.className = 'learning-block-field';
    return control;
  }

  function editField(view: EditorView, line: Line, label: string, field: TextField) {
    const control = button(`${label} ${field.value}`, () => {
      const input = document.createElement('input');
      input.className = 'learning-block-input';
      input.type = 'text';
      input.value = field.value;
      input.setAttribute('aria-label', label);
      input.spellcheck = false;
      input.autocapitalize = 'off';
      input.autocomplete = 'off';
      let finished = false;

      function finish(commit: boolean) {
        if (finished) return;
        finished = true;
        const value = input.value;
        if (commit && value !== field.value && input.isConnected) {
          const insert = JSON.stringify(value).slice(1, -1);
          applyChange(view, { from: field.from, to: field.to, insert }, line);
        } else {
          input.replaceWith(control);
        }
      }

      input.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        finish(event.key === 'Enter');
        const replacement = panel.querySelector<HTMLElement>(`[data-field-start="${field.from}"]`);
        (replacement ?? title).focus({ preventScroll: true });
      });
      input.addEventListener('blur', () => finish(true));
      control.replaceWith(input);
      input.focus();
      input.select();
    });
    control.className = 'learning-block-field';
    control.dataset.fieldStart = String(field.from);
    return control;
  }

  function deleteLine(view: EditorView, line: Line) {
    const doc = view.state.doc;
    view.dispatch({
      changes: {
        from: line.number === doc.lines && line.number > 1 ? line.from - 1 : line.from,
        to: line.number < doc.lines ? line.to + 1 : line.to,
      },
      effects: selectBlock.of(undefined),
      annotations: isolateHistory.of('full'),
    });
  }

  function takeSuggestion(view: EditorView, kind: SuggestionKind, changes: ChangeSet, line: Line) {
    const marks: ReturnType<typeof changedSpot.range>[] = [];
    let last = 0;
    changes.iterChanges((_from, _to, from, to, inserted) => {
      last = to;
      const start = from + (inserted.toString().startsWith('\n') ? 1 : 0);
      if (start < to) marks.push(changedSpot.range(start, to));
    });
    const anchor = kind === 'bass' || kind === 'hiHats' ? last : changes.mapPos(line.from);
    view.dispatch({
      changes,
      selection: { anchor },
      effects: [selectBlock.of(undefined), showSuggestion.of({ kind, marks: Decoration.set(marks) })],
      annotations: isolateHistory.of('full'),
      scrollIntoView: true,
    });
    const changedLine = view.state.doc.lineAt(anchor).number;
    frame.querySelector<HTMLButtonElement>(`.learning-block-chip[data-line="${changedLine}"]`)?.focus({ preventScroll: true });
  }

  function renderSuggestions(view: EditorView, line: Line, block: ReturnType<typeof parseLine>) {
    if (!canEvaluate()) return;
    const doc = view.state.doc;
    const suggestions = guardEvaluation(() => {
      const result = evaluateLearningDraft(doc.toString());
      return result?.ok ? suggestionsForLine(doc, result, line, block) : [];
    });
    if (!suggestions.length) return;
    const options = document.createElement('div');
    options.className = 'learning-suggestions';
    for (const suggestion of suggestions) {
      const copy = labels.suggestions[suggestion.kind];
      const option = document.createElement('article');
      option.setAttribute('aria-label', copy.name);
      const name = document.createElement('span');
      name.textContent = copy.name;
      const hear = button('▶', () => preview(suggestion.audition));
      hear.setAttribute('aria-label', labels.suggestions.preview(copy.name));
      option.append(name, hear, button(labels.suggestions.take, () => takeSuggestion(view, suggestion.kind, suggestion.changes, line)));
      options.append(option);
    }
    panel.append(options);
  }

  function render(view: EditorView) {
    updateEffect(view);
    const feedback = view.state.field(suggestionFeedback);
    explanation.textContent = feedback ? labels.suggestions[feedback.kind].explanation : '';
    const selection = view.state.field(selectedLine);
    const line = selection === undefined ? undefined : view.state.doc.lineAt(selection);
    const block = line && parseLine(line.text);
    panel.hidden = !block;
    if (!line || !block) return;

    title.textContent = labels.line(labels[block.kind], line.number);
    const remove = button('×', () => deleteLine(view, line));
    remove.setAttribute('aria-label', labels.deleteLine);
    const header = document.createElement('header');
    header.append(title, remove);
    const footer = document.createElement('footer');
    footer.append(button(labels.close, () => {
      view.dispatch({ effects: selectBlock.of(undefined) });
      frame.querySelector<HTMLButtonElement>(`.learning-block-chip[data-line="${line.number}"]`)?.focus({ preventScroll: true });
    }));
    panel.replaceChildren(header);
    const fields = document.createElement('div');
    fields.className = 'learning-block-fields';
    if (block.kind === 'raw') {
      const source = document.createElement('pre');
      source.textContent = line.text;
      const reason = document.createElement('p');
      reason.textContent = labels.reasons[block.reason];
      panel.append(source, reason);
    } else {
      fields.append(editField(view, line, block.head === 'note' ? labels.notes : labels.sounds, block.pattern));
      if (block.sound) fields.append(editField(view, line, labels.sound, block.sound));
      footer.prepend(button(labels.addEffect, () => addRoom(view, line)));
    }
    for (const field of block.numbers) fields.append(numberButton(view, line, field));
    if (block.kind !== 'raw' && block.head === 'note') {
      fields.append(button(block.staff ? labels.staffOff : labels.staffOn, () => {
        const change = block.staff ? { ...block.staff, insert: '' } : { from: block.end, to: block.end, insert: '._staff()' };
        applyChange(view, change, line);
      }));
    }
    if (fields.childElementCount) panel.append(fields);
    renderSuggestions(view, line, block);
    panel.append(footer);
  }

  function fitVisualViewport() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const covered = document.documentElement.clientHeight - viewport.height - viewport.offsetTop;
    page.style.setProperty('--learning-keyboard-offset', `${Math.max(0, covered)}px`);
    page.style.setProperty('--learning-sheet-height', `${viewport.height * 0.45}px`);
    keepLineVisible();
  }
  const dockSize = new ResizeObserver(() => {
    page.style.setProperty('--learning-dock-height', `${dock.offsetHeight}px`);
    keepLineVisible();
  });
  dockSize.observe(dock);
  window.visualViewport?.addEventListener('resize', fitVisualViewport);
  window.visualViewport?.addEventListener('scroll', fitVisualViewport);

  const extensions = [
    selectedLine,
    suggestionFeedback,
    chips,
    gutter({ class: 'learning-block-gutter', markers: view => view.state.field(chips) }),
    EditorView.decorations.compute([chips], state => {
      const lines = [];
      const cursor = state.field(chips).iter();
      while (cursor.value) {
        lines.push(Decoration.line({ class: 'learning-block-code-line' }).range(cursor.from));
        cursor.next();
      }
      return Decoration.set(lines);
    }),
    EditorView.updateListener.of(update => {
      if (update.docChanged || update.transactions.some(transaction => transaction.effects.some(command => command.is(selectBlock)))) {
        render(update.view);
      } else if (update.selectionSet && update.view.state.field(selectedLine) === undefined) {
        updateEffect(update.view);
      }
    }),
  ];

  function attach(view: EditorView) {
    // CodeMirror hides passive gutters. Only the gutter with controls needs an accessible name.
    const controls = view.dom.querySelector('.learning-block-gutter');
    controls?.parentElement?.removeAttribute('aria-hidden');
    for (const other of controls?.parentElement?.children ?? []) {
      if (other !== controls) other.setAttribute('aria-hidden', 'true');
    }
    for (let index = 1; index <= view.state.doc.lines; index++) {
      const line = view.state.doc.line(index);
      const block = parseLine(line.text);
      if (block && block.kind !== 'raw') {
        view.dispatch({ selection: { anchor: line.from } });
        break;
      }
    }
    render(view);
  }

  return { extensions, attach, close: () => { panel.hidden = true; panel.replaceChildren(); explanation.textContent = ''; } };
}
