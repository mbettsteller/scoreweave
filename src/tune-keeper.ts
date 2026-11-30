import type { en } from './locales/en';
import { pitchName } from './naming';
import { drawTunePicture } from './staff';
import { tuneMeasures, type Tune, type TuneBeat } from './tune';
import { deleteKeptTune, keepTune, listKeptTunes, updateKeptTune, type KeptTune } from './tune-storage';

export function setupTuneKeeper(
  root: HTMLElement,
  labels: typeof en.tune,
  actions: Pick<typeof en.voiceKeeper, 'delete' | 'confirmDelete' | 'yes' | 'no' | 'editFailed'>,
  language: string,
  currentTune: () => Tune,
  loadTune: (tune: Tune) => void,
) {
  const keep = root.querySelector<HTMLButtonElement>('#tune-keep')!;
  const row = root.querySelector<HTMLElement>('#tune-kept')!;
  const status = root.querySelector<HTMLElement>('#tune-keep-status')!;
  const remove = root.querySelector<HTMLButtonElement>('#tune-delete')!;
  const confirm = root.querySelector<HTMLElement>('#tune-delete-confirm')!;
  const yes = root.querySelector<HTMLButtonElement>('#tune-delete-yes')!;
  const no = root.querySelector<HTMLButtonElement>('#tune-delete-no')!;
  keep.textContent = labels.keep;
  row.setAttribute('aria-label', labels.kept);
  remove.textContent = actions.delete;
  confirm.setAttribute('aria-label', actions.confirmDelete);
  confirm.querySelector('span')!.textContent = actions.confirmDelete;
  yes.textContent = actions.yes;
  no.textContent = actions.no;

  let entries: KeptTune[] = [];
  let selected: number | undefined;
  let visit = 0;
  let pending = false;
  const pictures = new Map<number, { button: HTMLButtonElement; tune?: Tune }>();

  function select(id: number | undefined) {
    selected = id;
    confirm.hidden = true;
    renderActions();
    for (const [id, { button }] of pictures) {
      button.setAttribute('aria-pressed', String(id === selected));
    }
  }

  function renderActions() {
    keep.hidden = selected !== undefined;
    remove.hidden = selected === undefined || !confirm.hidden;
  }

  function render() {
    row.hidden = entries.length === 0;
    for (const [id, { button }] of pictures) {
      if (entries.some(entry => entry.id === id)) continue;
      button.remove();
      pictures.delete(id);
    }
    entries.forEach((entry, index) => {
      let picture = pictures.get(entry.id);
      if (!picture) {
        const button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => {
          if (pending) return;
          const current = entries.find(kept => kept.id === entry.id);
          if (!current) return;
          status.textContent = '';
          select(current.id);
          loadTune(current.tune);
        });
        picture = { button };
        pictures.set(entry.id, picture);
      }
      const { button } = picture;
      const atIndex = row.children[index] ?? null;
      if (button !== atIndex) row.insertBefore(button, atIndex);
      button.setAttribute('aria-pressed', String(entry.id === selected));
      if (picture.tune === entry.tune) return;
      picture.tune = entry.tune;
      const measures = tuneMeasures(entry.tune);
      const symbols = measures.map(measure => measure.map(pitch => pitch ? pitchName(pitch, language) : labels.rest));
      button.setAttribute('aria-label', labels.picture(symbols));
      button.replaceChildren(drawTunePicture(measures));
    });
  }

  keep.addEventListener('click', async () => {
    if (pending || selected !== undefined) return;
    const current = visit;
    const tune = currentTune();
    pending = true;
    status.textContent = '';
    try {
      const saved = await keepTune(tune);
      if (current !== visit) return;
      entries = saved.entries;
      const focusPicture = document.activeElement === keep;
      if (currentTune() === tune) select(saved.id);
      render();
      if (saved.id === undefined) status.textContent = labels.full;
      if (focusPicture && selected !== undefined) pictures.get(selected)?.button.focus();
    } catch {
      if (current === visit) status.textContent = labels.keepFailed;
    } finally {
      if (current === visit) pending = false;
    }
  });

  remove.addEventListener('click', () => {
    confirm.hidden = false;
    renderActions();
    status.textContent = '';
    no.focus();
  });

  no.addEventListener('click', () => {
    if (pending) return;
    confirm.hidden = true;
    renderActions();
    remove.focus();
  });

  yes.addEventListener('click', async () => {
    if (pending || selected === undefined) return;
    const id = selected;
    const current = visit;
    pending = true;
    try {
      await deleteKeptTune(id);
      if (current !== visit) return;
      const returnFocus = confirm.contains(document.activeElement);
      entries = entries.filter(entry => entry.id !== id);
      select(undefined);
      render();
      if (returnFocus) keep.focus();
    } catch {
      if (current === visit) status.textContent = labels.deleteFailed;
    } finally {
      if (current === visit) pending = false;
    }
  });

  async function open() {
    const current = ++visit;
    entries = [];
    select(undefined);
    pending = false;
    status.textContent = '';
    render();
    const saved = await listKeptTunes().catch(() => undefined);
    if (current !== visit || entries.length || !saved) return;
    entries = saved;
    render();
  }

  async function update(index: number, beat: TuneBeat) {
    if (selected === undefined) return;
    const id = selected;
    const current = visit;
    try {
      const updated = await updateKeptTune(id, index, beat);
      if (current !== visit) return;
      entries = entries.map(entry => entry.id === id ? updated : entry);
      render();
    } catch {
      if (current === visit && selected === id) status.textContent = actions.editFailed;
    }
  }

  return { open, update, close() { visit++; } };
}
