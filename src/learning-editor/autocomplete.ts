import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { type EditorState, StateEffect, StateField } from '@codemirror/state';
import { EditorView, keymap, showTooltip, tooltips, type Tooltip } from '@codemirror/view';
import { learningMethodNames } from '../staff-band/learning-expressions';
import { learningReplNames } from '../staff-band/learning-repl';
import { learningScope } from '../staff-band/learning-scope';
import { beginnerFunctions } from './beginner-help';
import { functionHelpSources } from './help-content';
import { offeredEditorSounds, registeredEditorSoundNames } from './sound-names';
import { editorSoundExample } from './sounds';
import './autocomplete.css';

type Completion = { name: string; description?: string; example?: string; language?: 'en' };
type Match = { from: number; to: number; suffix: string; prefix: string; kind: 'standalone' | 'method' | 'sound' };
type Options = { language: string; label: string; play: string; preview: (example: string) => void };

function matchCompletion(state: EditorState): Match | 'awaiting-syntax' | undefined {
  const selection = state.selection.main;
  if (!selection.empty || state.selection.ranges.length !== 1) return;
  const pos = selection.head;
  const tree = ensureSyntaxTree(state, pos, 25);
  if (!tree) return 'awaiting-syntax';
  const token = tree.resolveInner(pos, -1);
  const string = token.name === 'String' ? token : token.parent?.name === 'String' ? token.parent : undefined;
  if (string) {
    const args = string.parent;
    if (args?.name !== 'ArgList' || args.parent?.name !== 'CallExpression') return;
    if (args.firstChild?.nextSibling?.from !== string.from) return;
    const callee = args.prevSibling;
    const name = callee?.name === 'MemberExpression' ? callee.lastChild : callee;
    if (!name || !/^(s|sound)$/.test(state.sliceDoc(name.from, name.to))) return;
    if (state.sliceDoc(string.from, string.from + 1) !== '"') return;
    const prefix = state.sliceDoc(string.from + 1, pos).match(/(?:^|[\s,<\[{])([a-z0-9_]*)$/i)?.[1];
    if (prefix === undefined) return;
    const to = pos + (state.sliceDoc(pos, string.to).match(/^[a-z0-9_]*/i)?.[0].length ?? 0);
    const needsQuote = to === string.to && (string.to === string.from + 1 || state.sliceDoc(to - 1, to) !== '"');
    const suffix = needsQuote ? args.getChild(')') ? '"' : '")' : '';
    return { kind: 'sound', from: pos - prefix.length, to, suffix, prefix };
  }
  const kind = token.name === 'VariableName' ? 'standalone' : 'method';
  let { from, to } = token;
  if (kind === 'method') {
    if (token.parent?.name !== 'MemberExpression') return;
    if (token.name !== '.' && token.name !== 'PropertyName') return;
    if (token.name === '.') {
      from = token.to;
      const property = token.nextSibling;
      if (property?.name === 'PropertyName' && property.from === from) to = property.to;
    }
  }
  const suffix = /^\s*\(/.test(state.sliceDoc(to)) ? '' : '()';
  return { kind, from, to, prefix: state.sliceDoc(from, pos), suffix };
}

function functionOptions(names: readonly string[], language: string): Completion[] {
  const available = new Set(names);
  const preferred = Object.keys(beginnerFunctions).filter(name => available.delete(name));
  const order = [...preferred, ...[...available].sort()];
  return order.map(name => {
    const { beginner, reference } = functionHelpSources(name, language);
    if (beginner) return { name, description: beginner.description, example: beginner.example };
    return { name, description: reference?.description, language: 'en' };
  });
}

function matchingSounds(prefix: string): Completion[] {
  const names = prefix ? registeredEditorSoundNames() : offeredEditorSounds;
  return names.filter(name => /^[a-z0-9_]+$/.test(name) && name.startsWith(prefix)).slice(0, 40)
    .map(name => ({ name, example: editorSoundExample(name) }));
}

export const dismissCompletion = StateEffect.define<null>();

export function codeAutocomplete(options: Options) {
  const scopedFunctions = Object.entries(learningScope()).filter(([, value]) => typeof value === 'function').map(([name]) => name);
  const choices = {
    standalone: functionOptions([...scopedFunctions, ...learningReplNames, 'slider'], options.language),
    method: functionOptions(learningMethodNames(), options.language),
  };
  const focus = StateEffect.define<boolean>();
  const move = StateEffect.define<number>();
  type Menu = { match: Match; items: readonly Completion[] };
  type MenuState = { focused: boolean; menu?: Menu; selected: number; awaitingSyntax?: boolean };
  const associatedTooltips = new WeakMap<Menu, Tooltip>();
  const completion = StateField.define<MenuState>({
    create: () => ({ focused: false, selected: -1 }),
    update(value, transaction) {
      let focused = value.focused;
      let focusChanged = false;
      for (const effect of transaction.effects) {
        if (effect.is(dismissCompletion)) return { focused, selected: -1 };
        if (effect.is(move)) return { ...value, selected: effect.value };
        if (effect.is(focus)) {
          focused = effect.value;
          focusChanged = true;
        }
      }
      if (!focused) return value.focused ? { focused, selected: -1 } : value;
      // CodeMirror can publish a background parse without changing the document or selection.
      const syntaxUpdated = value.awaitingSyntax && syntaxTree(transaction.startState) !== syntaxTree(transaction.state);
      if (!focusChanged && !transaction.docChanged && !transaction.selection && !syntaxUpdated) return value;
      const match = matchCompletion(transaction.state);
      if (match === 'awaiting-syntax') return { focused, selected: -1, awaitingSyntax: true };
      const prefix = match?.prefix.toLowerCase() ?? '';
      const items = match && (match.kind === 'sound'
        ? matchingSounds(prefix)
        : choices[match.kind].filter(option => option.name.toLowerCase().startsWith(prefix)));
      return { focused, selected: -1, menu: match && items?.length ? { match, items } : undefined };
    },
  });

  function choose(view: EditorView, match: Match, option: Completion) {
    view.dispatch({
      changes: { from: match.from, to: match.to, insert: option.name + match.suffix },
      selection: { anchor: match.from + option.name.length + (match.suffix === '()' ? 1 : 0) },
      effects: dismissCompletion.of(null),
      scrollIntoView: true,
      userEvent: 'input.complete',
    });
  }

  function navigate(view: EditorView, direction: number) {
    const { menu, selected } = view.state.field(completion);
    if (!menu) return false;
    const next = selected < 0 && direction < 0 ? menu.items.length - 1
      : (selected + direction + menu.items.length) % menu.items.length;
    view.dispatch({ effects: move.of(next) });
    return true;
  }

  return [
    completion,
    EditorView.updateListener.of(({ view }) => {
      if (view.state.field(completion).focused === view.hasFocus) return;
      // Another transaction can supersede CodeMirror's queued focus transaction.
      queueMicrotask(() => {
        const current = view.state.field(completion, false);
        const focused = view.hasFocus;
        if (view.dom.isConnected && current && current.focused !== focused) {
          view.dispatch({ effects: focus.of(focused) });
        }
      });
    }),
    // Match the visible viewport when the phone keyboard is present.
    tooltips({ tooltipSpace: view => {
      const area = window.visualViewport;
      const left = area?.offsetLeft ?? 0;
      const top = area?.offsetTop ?? 0;
      const dock = view.dom.closest('#learning-editor')?.querySelector<HTMLElement>('.learning-editor-dock');
      return {
        left: left + 6, top: top + 6,
        right: left + (area?.width ?? window.innerWidth) - 6,
        bottom: top + (area?.height ?? window.innerHeight) - (dock?.offsetHeight ?? 0) - 6,
      };
    } }),
    showTooltip.compute([completion], state => {
      const menu = state.field(completion).menu;
      if (!menu) return null;
      const previous = associatedTooltips.get(menu);
      if (previous) return previous;
      const tooltip: Tooltip = {
        pos: menu.match.from,
        create(view) {
          const list = document.createElement('ul');
          list.className = 'learning-completion';
          list.setAttribute('aria-label', options.label);
          list.addEventListener('pointerdown', event => {
            if (event.button === 0 && (event.target as Element).closest('button')) event.preventDefault();
          });
          const rows = menu.items.map(option => {
            const row = document.createElement('li');
            const apply = document.createElement('button');
            apply.type = 'button';
            apply.tabIndex = -1;
            const name = document.createElement('code');
            name.textContent = option.name;
            apply.append(name);
            if (option.description) {
              const explanation = document.createElement('span');
              if (option.language) explanation.lang = option.language;
              explanation.textContent = option.description.replaceAll('`', '');
              apply.append(explanation);
            }
            apply.addEventListener('click', () => choose(view, menu.match, option));
            row.append(apply);
            if (option.example) {
              const example = option.example;
              const play = document.createElement('button');
              play.type = 'button';
              play.tabIndex = -1;
              play.className = 'learning-completion-play';
              play.setAttribute('aria-label', `${options.play} ${option.name}`);
              play.setAttribute('aria-keyshortcuts', 'Alt+Enter');
              play.textContent = '▶';
              play.addEventListener('click', () => options.preview(example));
              row.append(play);
            }
            list.append(row);
            return row;
          });
          return { dom: list, update({ startState, state }) {
            const previous = startState.field(completion).selected;
            const next = state.field(completion).selected;
            if (previous === next) return;
            rows[previous]?.firstElementChild?.removeAttribute('aria-current');
            rows[next]?.firstElementChild?.setAttribute('aria-current', 'true');
            if (rows[next]) {
              const item = rows[next];
              if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
              if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
              }
            }
          } };
        },
      };
      associatedTooltips.set(menu, tooltip);
      return tooltip;
    }),
    keymap.of([
      { key: 'ArrowDown', run: view => navigate(view, 1) },
      { key: 'ArrowUp', run: view => navigate(view, -1) },
      { key: 'Escape', run: view => {
        const { menu, awaitingSyntax } = view.state.field(completion);
        if (!menu && !awaitingSyntax) return false;
        view.dispatch({ effects: dismissCompletion.of(null) });
        return true;
      } },
      { key: 'Alt-Enter', run: view => {
        const { menu, selected } = view.state.field(completion);
        const example = menu?.items[selected]?.example;
        if (!example) return false;
        options.preview(example);
        return true;
      } },
      { key: 'Enter', run: view => {
        const { menu, selected } = view.state.field(completion);
        if (!menu || selected < 0) return false;
        choose(view, menu.match, menu.items[selected]);
        return true;
      } },
    ]),
  ];
}
