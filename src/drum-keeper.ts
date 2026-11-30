import type { DrumLoop } from './drum-loop';
import { deleteKeptDrumLoop, keepDrumLoop, listKeptDrumLoops, type KeptDrumLoop } from './drum-storage';
import type { en } from './locales/en';
import { voicePictures, type VoicePicture } from './voice-pictures';

export function setupDrumKeeper(
  root: HTMLElement,
  copy: typeof en.drumKeeper,
  labels: Pick<typeof en.voiceKeeper, 'choosePicture' | 'pictures' | 'delete' | 'confirmDelete' | 'yes' | 'no'>,
  currentLoop: () => DrumLoop,
  loadLoop: (entry: KeptDrumLoop) => void,
) {
  const keep = root.querySelector<HTMLButtonElement>('#drum-keep')!;
  const row = root.querySelector<HTMLElement>('#drum-kept')!;
  const picker = root.querySelector<HTMLElement>('#drum-picture-picker')!;
  const remove = root.querySelector<HTMLButtonElement>('#drum-delete')!;
  const confirm = root.querySelector<HTMLElement>('#drum-delete-confirm')!;
  const yes = root.querySelector<HTMLButtonElement>('#drum-delete-yes')!;
  const no = root.querySelector<HTMLButtonElement>('#drum-delete-no')!;
  const status = root.querySelector<HTMLElement>('#drum-keep-status')!;

  keep.textContent = copy.keep;
  row.setAttribute('aria-label', copy.kept);
  picker.setAttribute('aria-label', labels.choosePicture);
  picker.querySelector('p')!.textContent = labels.choosePicture;
  remove.textContent = labels.delete;
  confirm.setAttribute('aria-label', labels.confirmDelete);
  confirm.querySelector('span')!.textContent = labels.confirmDelete;
  yes.textContent = labels.yes;
  no.textContent = labels.no;

  type PictureChoice = { loop: DrumLoop; trigger: HTMLButtonElement; onKept: (entry: KeptDrumLoop) => void };
  let choice: PictureChoice | undefined;
  let entries: KeptDrumLoop[] = [];
  let selected: { id: number; picture: VoicePicture; loop: DrumLoop } | undefined;
  let busy: Promise<void> | undefined;
  let visit = 0;
  let choiceRequest = 0;

  function beginStorage() {
    let release!: () => void;
    const operation = new Promise<void>(resolve => { release = resolve; });
    busy = operation;
    return () => {
      if (busy === operation) busy = undefined;
      release();
    };
  }

  function pictureButton(picture: VoicePicture) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = voicePictures[picture];
    button.setAttribute('aria-label', labels.pictures[picture]);
    return button;
  }

  const pictures = (Object.keys(voicePictures) as VoicePicture[]).map(picture => {
    const select = pictureButton(picture);
    const assign = pictureButton(picture);
    row.append(select);
    picker.append(assign);
    select.addEventListener('click', () => {
      const entry = entries.find(kept => kept.picture === picture);
      if (!entry || busy) return;
      load(entry);
    });
    assign.addEventListener('click', () => void save(picture));
    return { picture, select, assign };
  });

  function refresh() {
    const selectedId = selected?.id;
    if (selectedId !== undefined && !entries.some(entry => entry.id === selectedId)) {
      selected = undefined;
      confirm.hidden = true;
    }
    remove.hidden = selected === undefined || !confirm.hidden;
    row.hidden = entries.length === 0;
    for (const { picture, select, assign } of pictures) {
      const entry = entries.find(kept => kept.picture === picture);
      select.hidden = !entry;
      assign.hidden = !!entry;
      select.setAttribute('aria-pressed', String(!!entry && selected?.id === entry.id));
    }
  }

  function setChoice(next?: PictureChoice) {
    choice?.trigger.setAttribute('aria-expanded', 'false');
    choice = next;
    picker.hidden = !next;
    next?.trigger.setAttribute('aria-expanded', 'true');
  }

  function selectEntry({ id, picture }: KeptDrumLoop) {
    selected = { id, picture, loop: currentLoop() };
    confirm.hidden = true;
    setChoice();
    status.textContent = '';
    refresh();
  }

  function load(entry: KeptDrumLoop) {
    loadLoop(entry);
    selectEntry(entry);
  }

  function reset() {
    visit++;
    busy = undefined;
    entries = [];
    selected = undefined;
    confirm.hidden = true;
    setChoice();
    status.textContent = '';
    refresh();
  }

  async function open() {
    reset();
    const current = visit;
    const saved = await listKeptDrumLoops().catch(() => undefined);
    if (current !== visit || busy || !saved) return;
    entries = saved;
    refresh();
  }

  async function choosePicture(loop: DrumLoop, trigger: HTMLButtonElement, onKept = load) {
    const current = visit;
    const request = ++choiceRequest;
    // An import can arrive while Keep is still loading the available pictures.
    while (busy && current === visit && request === choiceRequest) await busy;
    if (current !== visit || request !== choiceRequest) return;
    setChoice();
    confirm.hidden = true;
    refresh();
    status.textContent = '';
    const finish = beginStorage();
    try {
      const saved = await listKeptDrumLoops();
      if (current !== visit || request !== choiceRequest) return;
      entries = saved;
      refresh();
      const firstFree = pictures.find(({ assign }) => !assign.hidden);
      if (!firstFree) {
        status.textContent = copy.full;
        return;
      }
      setChoice({ loop, trigger, onKept });
      firstFree.assign.focus();
    } catch {
      if (current === visit && request === choiceRequest) status.textContent = copy.keepFailed;
    } finally {
      finish();
    }
  }

  keep.addEventListener('click', () => {
    if (busy) return;
    if (choice?.trigger === keep) {
      setChoice();
      return;
    }
    const loop = currentLoop();
    void choosePicture(loop, keep, entry => {
      if (currentLoop() === loop) selectEntry(entry);
    });
  });

  async function save(picture: VoicePicture) {
    if (busy || !choice) return;
    const { loop, trigger, onKept } = choice;
    const current = visit;
    const finish = beginStorage();
    let entry: KeptDrumLoop;
    try {
      entry = await keepDrumLoop(picture, loop);
    } catch (error) {
      if (current !== visit) return;
      let full = false;
      if (error instanceof DOMException && error.name === 'ConstraintError') {
        const saved = await listKeptDrumLoops().catch(() => undefined);
        if (current !== visit) return;
        if (saved) {
          entries = saved;
          refresh();
          full = pictures.every(({ assign }) => assign.hidden);
        }
      }
      setChoice();
      status.textContent = full ? copy.full : copy.keepFailed;
      trigger.focus();
      return;
    } finally {
      finish();
    }
    if (current !== visit) return;

    entries.push(entry);
    setChoice();
    onKept(entry);
    refresh();
    if (selected?.id === entry.id) {
      pictures.find(item => item.picture === picture)?.select.focus();
    } else {
      trigger.focus();
    }
  }

  remove.addEventListener('click', () => {
    if (busy) return;
    setChoice();
    status.textContent = '';
    confirm.hidden = false;
    refresh();
    no.focus();
  });

  no.addEventListener('click', () => {
    if (busy) return;
    confirm.hidden = true;
    status.textContent = '';
    refresh();
    remove.focus();
  });

  yes.addEventListener('click', async () => {
    if (busy || !selected) return;
    const { id } = selected;
    const current = visit;
    const finish = beginStorage();
    try {
      await deleteKeptDrumLoop(id);
      if (current !== visit) return;
      entries = entries.filter(entry => entry.id !== id);
      refresh();
      keep.focus();
    } catch {
      if (current === visit) status.textContent = copy.deleteFailed;
    } finally {
      finish();
    }
  });

  return {
    open,
    reset,
    choosePicture,
    report(message: string) { status.textContent = message; },
    selectedPicture: () => selected?.loop === currentLoop() ? selected.picture : undefined,
  };
}
