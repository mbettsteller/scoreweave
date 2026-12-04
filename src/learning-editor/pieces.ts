import type { en } from '../locales/en';
import { deletePiece, keepPiece, listPieces, renamePiece, type KeptPiece } from './piece-storage';

const nameLimit = 40;

function cleanName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, nameLimit);
}

// Kept pieces of code on this device. The editor's own code slot stays the working slot.
export function setupPieces(
  page: HTMLElement,
  labels: typeof en.learningEditor.pieces,
  shareLabels: typeof en.learningEditor.share,
  currentCode: () => string,
  loadCode: (code: string) => void,
  actions: { share: (code: string) => Promise<string>; openOnStrudel: (code: string) => string },
) {
  const section = page.querySelector<HTMLDetailsElement>('.learning-pieces')!;
  const heading = section.querySelector<HTMLElement>('summary')!;
  const name = section.querySelector<HTMLInputElement>('.learning-pieces-name')!;
  const keep = section.querySelector<HTMLButtonElement>('.learning-pieces-keep-button')!;
  const form = section.querySelector<HTMLFormElement>('.learning-pieces-keep')!;
  const list = section.querySelector<HTMLElement>('.learning-pieces-list')!;
  const status = section.querySelector<HTMLElement>('.learning-pieces-status')!;
  heading.textContent = labels.heading;
  name.setAttribute('aria-label', labels.name);
  name.placeholder = labels.name;
  keep.textContent = labels.keepNamed;
  list.setAttribute('aria-label', labels.kept);

  // The activity bar sits over the bottom of a phone screen; a message must land above it.
  function say(text: string) {
    status.textContent = text;
    if (text) status.scrollIntoView({ block: 'nearest' });
  }

  let entries: KeptPiece[] = [];
  let visit = 0;

  function defaultName(kept: KeptPiece[]) {
    const used = new Set(kept.map(piece => piece.name));
    let number = 1;
    while (used.has(labels.defaultName(number))) number++;
    return labels.defaultName(number);
  }

  function render() {
    list.replaceChildren(...entries.map(piece => {
      const row = document.createElement('div');
      row.className = 'learning-pieces-row';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'learning-pieces-open';
      open.textContent = piece.name;
      open.addEventListener('click', () => {
        const unsaved = !entries.some(kept => kept.code === currentCode());
        if (unsaved && !window.confirm(labels.confirmOpen)) return;
        status.textContent = '';
        loadCode(piece.code);
      });
      const share = document.createElement('button');
      share.type = 'button';
      share.textContent = shareLabels.button;
      share.setAttribute('aria-label', labels.shareNamed(piece.name));
      share.addEventListener('click', async () => { say(await actions.share(piece.code)); });
      const strudel = document.createElement('button');
      strudel.type = 'button';
      strudel.textContent = shareLabels.openOnStrudel;
      strudel.setAttribute('aria-label', labels.strudelNamed(piece.name));
      strudel.addEventListener('click', () => { say(actions.openOnStrudel(piece.code)); });
      const rename = document.createElement('button');
      rename.type = 'button';
      rename.textContent = labels.rename;
      rename.setAttribute('aria-label', labels.renameNamed(piece.name));
      rename.addEventListener('click', async () => {
        const next = cleanName(window.prompt(labels.renamePrompt, piece.name) ?? '');
        if (!next || next === piece.name) return;
        const current = visit;
        try {
          await renamePiece(piece.id, next);
          if (current !== visit) return;
          entries = entries.map(kept => kept.id === piece.id ? { ...kept, name: next } : kept);
          status.textContent = '';
          render();
          list.querySelectorAll<HTMLElement>('.learning-pieces-row')[entries.findIndex(kept => kept.id === piece.id)]
            ?.querySelector('button')?.focus();
        } catch {
          if (current === visit) status.textContent = labels.failed;
        }
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = labels.delete;
      remove.setAttribute('aria-label', labels.deleteNamed(piece.name));
      remove.addEventListener('click', async () => {
        if (!window.confirm(labels.confirmDelete(piece.name))) return;
        const current = visit;
        try {
          await deletePiece(piece.id);
          if (current !== visit) return;
          entries = entries.filter(kept => kept.id !== piece.id);
          status.textContent = '';
          render();
          name.focus();
        } catch {
          if (current === visit) status.textContent = labels.failed;
        }
      });
      row.append(open, share, strudel, rename, remove);
      return row;
    }));
    list.hidden = entries.length === 0;
  }

  async function keepCurrent() {
    const current = visit;
    const typed = cleanName(name.value);
    try {
      const saved = await keepPiece(kept => typed || defaultName(kept), currentCode());
      if (current !== visit) return;
      entries = saved.entries;
      render();
      if (saved.id === undefined) say(labels.full);
      else {
        const piece = entries.find(kept => kept.id === saved.id)!;
        say(saved.merged ? labels.alreadyKept(piece.name) : labels.keptNamed(piece.name));
        name.value = '';
        // The message sits just above the row; show the row whole, clear of the activity bar.
        list.querySelectorAll('.learning-pieces-row')[entries.indexOf(piece)]?.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (current === visit) status.textContent = labels.failed;
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); void keepCurrent(); });
  // The editor header keeps the piece in one tap; the panel opens to show the result.
  page.querySelector<HTMLButtonElement>('#learning-editor-keep')!.addEventListener('click', () => {
    section.open = true;
    void keepCurrent();
  });

  async function open() {
    const current = ++visit;
    entries = [];
    status.textContent = '';
    name.value = '';
    render();
    const saved = await listPieces().catch(() => undefined);
    if (current !== visit || !saved) return;
    entries = saved;
    render();
  }

  return { open, close() { visit++; } };
}
