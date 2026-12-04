// The kept voice that plays as `my_voice` in code. Without a choice, the newest kept voice is used.
const key = 'scoreweave.selected-voice';

export function selectedVoiceId() {
  try {
    const id = Number(localStorage.getItem(key));
    return Number.isInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

export function rememberSelectedVoice(id: number) {
  try {
    localStorage.setItem(key, String(id));
  } catch {
    // The choice then lasts only until the next page load.
  }
}
