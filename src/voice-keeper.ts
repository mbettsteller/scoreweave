import type { en } from './locales/en';
import { downloadVoiceSound } from './voice-export';
import { rememberSelectedVoice } from './selected-voice';
import { voiceCodeName, voicePictures, type VoicePicture } from './voice-pictures';
import type { VoiceSound, VoiceSoundEdit } from './voice-sound';
import { deleteKeptVoice, keepVoice, listKeptVoices, updateKeptVoice, type KeptVoiceSound } from './voice-storage';

export function setupVoiceKeeper(
  root: HTMLElement,
  copy: typeof en.voiceKeeper,
  actions: {
    select: (sound: VoiceSound) => void;
    toggleEditor: (sound: VoiceSound, save: (sound: VoiceSound, change: VoiceSoundEdit) => void) => void;
    deleted: () => void;
  },
) {
  const keep = root.querySelector<HTMLButtonElement>('#demo-voice-keep')!;
  const row = root.querySelector<HTMLElement>('#demo-voice-kept')!;
  const picker = root.querySelector<HTMLElement>('#demo-voice-picture-picker')!;
  const edit = root.querySelector<HTMLButtonElement>('#demo-voice-edit')!;
  const exportVoice = root.querySelector<HTMLButtonElement>('#demo-voice-export')!;
  const remove = root.querySelector<HTMLButtonElement>('#demo-voice-delete')!;
  const confirm = root.querySelector<HTMLElement>('#demo-voice-delete-confirm')!;
  const yes = confirm.querySelector<HTMLButtonElement>('#demo-voice-delete-yes')!;
  const no = confirm.querySelector<HTMLButtonElement>('#demo-voice-delete-no')!;
  const codeName = root.querySelector<HTMLElement>('#demo-voice-code-name')!;
  const status = root.querySelector<HTMLElement>('#demo-voice-keep-status')!;

  keep.textContent = copy.keep;
  row.setAttribute('aria-label', copy.kept);
  picker.setAttribute('aria-label', copy.choosePicture);
  picker.querySelector('p')!.textContent = copy.choosePicture;
  edit.textContent = copy.edit;
  exportVoice.textContent = copy.export;
  remove.textContent = copy.delete;
  confirm.setAttribute('aria-label', copy.confirmDelete);
  confirm.querySelector('span')!.textContent = copy.confirmDelete;
  yes.textContent = copy.yes;
  no.textContent = copy.no;

  let current: VoiceSound | undefined;
  let keptId: number | undefined;
  let entries: KeptVoiceSound[] = [];
  let busy = false;

  function pictureButton(picture: VoicePicture) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = voicePictures[picture];
    button.setAttribute('aria-label', copy.pictures[picture]);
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
      setCurrent(entry.sound, entry.id);
      actions.select(entry.sound);
    });
    assign.addEventListener('click', () => void save(picture));
    return { picture, select, assign };
  });

  function refresh() {
    row.hidden = entries.length === 0;
    keep.hidden = current === undefined || keptId !== undefined;
    const keptEntry = entries.find(kept => kept.id === keptId);
    codeName.hidden = !keptEntry;
    if (keptEntry) codeName.textContent = copy.inCode(voiceCodeName(keptEntry.picture));
    const hideKeptActions = keptId === undefined || !confirm.hidden;
    edit.hidden = hideKeptActions;
    exportVoice.hidden = hideKeptActions;
    remove.hidden = hideKeptActions;
    for (const { picture, select, assign } of pictures) {
      const entry = entries.find(kept => kept.picture === picture);
      select.hidden = !entry;
      assign.hidden = !!entry;
      select.setAttribute('aria-pressed', String(!!entry && entry.id === keptId));
    }
  }

  function showPicker(open: boolean) {
    picker.hidden = !open;
    keep.setAttribute('aria-expanded', String(open));
  }

  function showEditor(open: boolean) {
    edit.setAttribute('aria-expanded', String(open));
  }

  function setCurrent(sound?: VoiceSound, id?: number) {
    current = sound;
    keptId = id;
    if (id !== undefined) rememberSelectedVoice(id);
    showPicker(false);
    confirm.hidden = true;
    status.textContent = '';
    refresh();
  }

  const loaded = listKeptVoices().then(voices => {
    entries = voices;
    refresh();
  }).catch(() => {
    // Keeping remains available and retries storage when the learner chooses it.
  });

  keep.addEventListener('click', async () => {
    if (busy || !current || keptId !== undefined) return;
    if (!picker.hidden) {
      showPicker(false);
      return;
    }

    const sound = current;
    busy = true;
    try {
      await loaded;
      entries = await listKeptVoices();
      refresh();
      if (current !== sound) return;
      const firstFree = pictures.find(({ assign }) => !assign.hidden);
      if (!firstFree) {
        status.textContent = copy.full;
        return;
      }
      status.textContent = '';
      showPicker(true);
      firstFree.assign.focus();
    } catch {
      if (current === sound) status.textContent = copy.keepFailed;
    } finally {
      busy = false;
    }
  });

  async function save(picture: VoicePicture) {
    if (busy || !current || keptId !== undefined || picker.hidden) return;
    const sound = current;
    busy = true;
    try {
      const entry = await keepVoice(picture, sound);
      entries.push(entry);
      if (current === sound) {
        setCurrent(sound, entry.id);
        pictures.find(item => item.picture === picture)?.select.focus();
      } else {
        refresh();
      }
    } catch (error) {
      let full = false;
      if (error instanceof DOMException && error.name === 'ConstraintError') {
        const saved = await listKeptVoices().catch(() => undefined);
        if (saved) {
          entries = saved;
          refresh();
          full = pictures.every(({ assign }) => assign.hidden);
        }
      }
      if (current === sound) {
        showPicker(false);
        status.textContent = full ? copy.full : copy.keepFailed;
        keep.focus();
      }
    } finally {
      busy = false;
    }
  }

  async function saveEdit(id: number, sound: VoiceSound, change: VoiceSoundEdit) {
    const entry = entries.find(entry => entry.id === id);
    if (keptId !== id || !entry) return;
    entry.sound = current = sound;
    status.textContent = '';
    try {
      await updateKeptVoice(id, change);
      if (keptId === id && current === sound) status.textContent = copy.editSaved;
    } catch {
      if (keptId === id && current === sound) status.textContent = copy.editFailed;
    }
  }

  edit.addEventListener('click', () => {
    if (busy || !current || keptId === undefined) return;
    const id = keptId;
    actions.toggleEditor(current, (sound, change) => void saveEdit(id, sound, change));
  });

  exportVoice.addEventListener('click', () => {
    const entry = entries.find(kept => kept.id === keptId);
    if (entry && current) downloadVoiceSound(current, entry.picture);
  });

  remove.addEventListener('click', () => {
    if (busy) return;
    confirm.hidden = false;
    refresh();
    no.focus();
  });
  no.addEventListener('click', () => {
    if (busy) return;
    confirm.hidden = true;
    refresh();
    remove.focus();
  });
  yes.addEventListener('click', async () => {
    if (busy || keptId === undefined) return;
    const id = keptId;
    busy = true;
    try {
      await deleteKeptVoice(id);
      entries = entries.filter(entry => entry.id !== id);
      if (keptId === id) {
        setCurrent();
        actions.deleted();
      } else {
        refresh();
      }
    } catch {
      if (keptId === id) status.textContent = copy.deleteFailed;
    } finally {
      busy = false;
    }
  });

  return { setCurrent, showEditor };
}
