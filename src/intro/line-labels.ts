import { StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import type { en } from '../locales/en';

class LineLabel extends WidgetType {
  constructor(private title: string, private effect?: string) {
    super();
  }

  toDOM() {
    const row = document.createElement('div');
    row.className = 'intro-line-label';
    const title = document.createElement('span');
    title.textContent = this.title;
    row.append(title);
    if (this.effect) {
      const effect = document.createElement('span');
      effect.className = 'intro-line-effect';
      effect.setAttribute('aria-hidden', 'true');
      effect.textContent = this.effect;
      row.append(effect);
    }
    return row;
  }
}

export function introLineLabels(labels: typeof en.intro.lines) {
  const headings = [
    new LineLabel(labels.melody, labels.effect),
    new LineLabel(labels.drum),
    new LineLabel(labels.bass),
  ].map(widget => Decoration.widget({ widget, block: true, side: -1 }));
  const spacer = Decoration.line({ class: 'intro-line-spacer' });
  const melody = Decoration.line({ class: 'intro-melody-line' });

  function decorate(doc: Text) {
    const ranges = [];
    let index = 0;
    // Keep the program's blank separators in the source while using their
    // visual space for the label above each statement.
    for (let number = 2; number <= doc.lines; number++) {
      const line = doc.line(number);
      if (!line.length) {
        ranges.push(spacer.range(line.from));
      } else if (index < headings.length) {
        ranges.push(headings[index].range(line.from));
        if (index === 0) ranges.push(melody.range(line.from));
        index++;
      }
    }
    return Decoration.set(ranges, true);
  }

  return StateField.define({
    create: state => decorate(state.doc),
    update: (value, transaction) => transaction.docChanged ? decorate(transaction.newDoc) : value,
    provide: field => EditorView.decorations.from(field),
  });
}
