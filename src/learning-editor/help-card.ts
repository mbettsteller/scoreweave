import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { StateEffect, StateField, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { en } from '../locales/en';
import { dismissCompletion } from './autocomplete';
import { helpForWord, type HelpEntry, type HelpWord } from './help-content';
import './help-card.css';

type OpenCard = { pos: number; entry: HelpEntry };
type Options = typeof en.learningEditor.help & {
  language: string;
  play: string;
  preview: (example: string) => void;
};

function calleeName(node: SyntaxNode | null) {
  if (node?.name === 'VariableName') return node;
  if (node?.name === 'MemberExpression') return node.getChild('PropertyName');
  return null;
}

function miniCall(node: SyntaxNode) {
  const parent = node.parent;
  if (parent?.name === 'ArgList' && parent.firstChild?.nextSibling?.from === node.from) {
    return calleeName(parent.prevSibling);
  }
  if (parent?.name === 'MemberExpression' && parent.firstChild?.from === node.from
    && parent.nextSibling?.name === 'ArgList') return calleeName(parent);
  return null;
}

export function codeHelp(options: Options) {
  const setCard = StateEffect.define<OpenCard | null>();
  const lookup = (word: HelpWord) => helpForWord(word, options.language, options);

  function markers(view: EditorView) {
    const ranges: Range<Decoration>[] = [];
    const add = (word: HelpWord, from: number, to: number) => {
      if (!lookup(word)) return;
      const mark = Decoration.mark({ attributes: { 'data-learning-help': word.name, 'data-help-kind': word.kind } });
      ranges.push(mark.range(from, to));
    };
    for (const { from, to } of view.visibleRanges) {
      syntaxTree(view.state).iterate({ from, to, enter({ name, from, to, node }) {
        if (name === 'VariableName' || name === 'PropertyName') {
          const callee = name === 'VariableName' ? node : node.parent;
          if (callee?.nextSibling?.name === 'ArgList' && callee.parent?.name === 'CallExpression') {
            add({ kind: 'function', name: view.state.sliceDoc(from, to) }, from, to);
          }
        } else if (name === 'String') {
          const name = miniCall(node);
          if (!name) return;
          const call = view.state.sliceDoc(name.from, name.to);
          const kind = call === 'note' ? 'note' : /^(s|sound)$/.test(call) ? 'sound' : undefined;
          if (!kind) return;
          for (const token of view.state.sliceDoc(from + 1, to).matchAll(/[a-z_][a-z_0-9#-]*/gi)) {
            const start = from + 1 + token.index;
            add({ kind, name: token[0] }, start, start + token[0].length);
          }
        }
      } });
    }
    return Decoration.set(ranges, true);
  }

  class CardWidget extends WidgetType {
    constructor(readonly entry: HelpEntry, readonly pos: number) { super(); }
    eq(other: CardWidget) { return this.entry.kind === other.entry.kind && this.entry.name === other.entry.name && this.pos === other.pos; }
    toDOM(view: EditorView) {
      const { name, description, example, referenceExample, alternatives, language } = this.entry;
      const card = document.createElement('section');
      card.className = 'learning-help-card';
      card.setAttribute('aria-label', `${options.help} ${name}`);
      const title = document.createElement('code');
      title.textContent = name;
      const sentence = document.createElement('p');
      if (language) sentence.lang = language;
      sentence.textContent = description.replaceAll('`', '');
      const header = document.createElement('header');
      header.append(title);
      if (example) header.append(button('▶', `${options.play} ${name}`, () => options.preview(example)));
      const close = button('×', options.close, event => {
        view.dispatch({ effects: setCard.of(null) });
        if (event.detail === 0) view.focus();
      });
      close.className = 'learning-help-close';
      header.append(close);
      card.append(header, sentence);
      if (referenceExample) {
        const source = document.createElement('pre');
        const code = document.createElement('code');
        code.textContent = referenceExample;
        source.append(code);
        card.append(source);
      }
      if (alternatives.length) {
        const related = document.createElement('div');
        related.className = 'learning-help-related';
        const label = document.createElement('span');
        label.textContent = options.tryAlso;
        related.append(label);
        for (const word of alternatives) {
          const entry = lookup(word);
          if (entry) related.append(button(word.name, word.name, () => {
            view.dispatch({ effects: setCard.of({ pos: this.pos, entry }) });
            view.dom.querySelector<HTMLElement>('.learning-help-close')?.focus();
          }));
        }
        if (related.childElementCount > 1) card.append(related);
      }
      return card;
    }
  }

  const card = StateField.define<OpenCard | null>({
    create: () => null,
    update(previous, transaction) {
      for (const effect of transaction.effects) {
        if (!effect.is(setCard)) continue;
        const next = effect.value;
        return next && previous?.pos === next.pos && previous.entry.kind === next.entry.kind
          && previous.entry.name === next.entry.name ? previous : next;
      }
      return transaction.docChanged ? null : previous;
    },
    provide: field => EditorView.decorations.compute([field], state => {
      const current = state.field(field);
      if (!current) return Decoration.none;
      const { pos, entry } = current;
      const widget = new CardWidget(entry, pos);
      return Decoration.set([Decoration.widget({ widget, block: true, side: 10 }).range(pos)]);
    }),
  });

  function markedWord(event: Event) {
    return event.target instanceof Element ? event.target.closest<HTMLElement>('[data-learning-help]') : null;
  }

  function show(view: EditorView, marker: HTMLElement, clicked = false) {
    const name = marker.dataset.learningHelp;
    const kind = marker.dataset.helpKind;
    if (!name || (kind !== 'function' && kind !== 'sound' && kind !== 'note')) return;
    const entry = lookup({ name, kind });
    if (!entry) return;
    const pos = view.state.doc.lineAt(view.posAtDOM(marker)).to;
    const effects: StateEffect<unknown>[] = [setCard.of({ pos, entry })];
    if (clicked) effects.push(dismissCompletion.of(null));
    view.dispatch({ effects });
  }

  return [
    card,
    ViewPlugin.fromClass(class {
      decorations: DecorationSet;
      constructor(view: EditorView) { this.decorations = markers(view); }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = markers(update.view);
        }
      }
    }, { decorations: plugin => plugin.decorations }),
    EditorView.domEventHandlers({
      pointerover(event, view) {
        if (event.pointerType !== 'mouse') return;
        const marker = markedWord(event);
        if (marker) show(view, marker);
      },
      pointerdown(event, view) {
        if (event.pointerType === 'touch' && !view.hasFocus && markedWord(event)) event.preventDefault();
      },
      click(event, view) {
        const marker = markedWord(event);
        if (marker) show(view, marker, true);
        else if (view.state.field(card) && view.contentDOM.contains(event.target as Node)) {
          view.dispatch({ effects: setCard.of(null) });
        }
      },
    }),
    keymap.of([{ key: 'Escape', run: view => {
      if (!view.state.field(card)) return false;
      view.dispatch({ effects: setCard.of(null) });
      return true;
    } }]),
  ];
}

function button(text: string, label: string, action: (event: MouseEvent) => void) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = text;
  if (text !== label) control.setAttribute('aria-label', label);
  control.addEventListener('click', action);
  return control;
}
