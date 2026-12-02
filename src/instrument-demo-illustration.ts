import type { DemoInstrument } from './instrument-demo-audio';
import { demoPitches, type DemoPitch } from './instrument-demo-score';

export function createInstrumentIllustration(
  host: HTMLElement,
  copy: Record<DemoInstrument, string>,
  keyLabel: (pitch: DemoPitch) => { letter: string; name: string },
  playKey: (pitch: DemoPitch) => void,
) {
  const piano = artwork('piano');
  const marimba = artwork('marimba');
  for (const boundary of [1, 2, 4, 5]) {
    const key = document.createElement('span');
    key.className = 'demo-black-key';
    key.style.left = `${boundary * 100 / demoPitches.length}%`;
    piano.keys.append(key);
  }
  const voice = document.createElement('div');
  voice.className = 'demo-instrument-patch demo-singing-art';
  const face = document.createElement('span');
  face.className = 'demo-singing-face';
  face.setAttribute('aria-hidden', 'true');
  const mouth = document.createElement('span');
  mouth.className = 'demo-singing-mouth';
  face.append(mouth);
  const keys = document.createElement('div');
  keys.className = 'demo-singing-keys';
  keys.setAttribute('role', 'group');
  keys.setAttribute('aria-label', copy.voice);
  const voiceKeys = demoPitches.map(pitch => {
    const button = document.createElement('button');
    const { letter, name } = keyLabel(pitch);
    button.type = 'button';
    button.textContent = letter;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => playKey(pitch));
    keys.append(button);
    return { pitch, button };
  });
  voice.append(face, keys);
  host.append(voice);

  const mallets = ['left', 'right'].map(side => {
    const mallet = document.createElement('span');
    mallet.className = `demo-mallet demo-mallet-${side}`;
    marimba.keys.append(mallet);
    return mallet;
  });
  let nextMallet = 0;
  let strike: Animation | undefined;
  let melodyPitch: DemoPitch | undefined;
  let keyedPitches: readonly DemoPitch[] = [];

  function artwork(instrument: Exclude<DemoInstrument, 'voice'>) {
    const art = document.createElement('div');
    art.className = `demo-instrument-patch demo-${instrument}-art`;
    art.setAttribute('role', 'img');
    art.setAttribute('aria-label', copy[instrument]);
    const keys = document.createElement('div');
    keys.className = 'demo-instrument-keys';
    for (const pitch of demoPitches) {
      const key = document.createElement('span');
      key.className = 'demo-voice-key';
      key.dataset.pitch = pitch;
      keys.append(key);
    }
    art.append(keys);
    host.append(art);
    return { art, keys };
  }

  function show(instrument: DemoInstrument, pitch?: DemoPitch) {
    strike?.cancel();
    strike = undefined;
    piano.art.hidden = instrument !== 'piano';
    marimba.art.hidden = instrument !== 'marimba';
    voice.hidden = instrument !== 'voice';
    melodyPitch = instrument === 'voice' ? pitch : undefined;
    showSinging();
    for (const { art } of [piano, marimba]) {
      delete art.dataset.sounding;
      art.querySelector('[data-struck]')?.removeAttribute('data-struck');
    }
    if (!pitch || instrument === 'voice') return;
    const { art, keys } = instrument === 'piano' ? piano : marimba;
    art.dataset.sounding = pitch;
    keys.querySelector(`[data-pitch="${pitch}"]`)?.setAttribute('data-struck', '');
    if (instrument !== 'marimba' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = `${(demoPitches.indexOf(pitch) + 0.5) * 100 / demoPitches.length}%`;
    strike = mallets[nextMallet].animate([
      {},
      { left: target, transform: 'translate(-50%, 1.65rem) rotate(-12deg)', offset: 0.24 },
      {},
    ], { duration: 145, easing: 'ease-out' });
    nextMallet = (nextMallet + 1) % mallets.length;
  }

  function showSinging() {
    for (const { pitch, button } of voiceKeys) {
      button.toggleAttribute('data-struck', pitch === melodyPitch || keyedPitches.includes(pitch));
    }
    face.toggleAttribute('data-singing', melodyPitch !== undefined || keyedPitches.length > 0);
  }

  function followKeys(pitches: readonly DemoPitch[]) {
    keyedPitches = pitches;
    showSinging();
  }

  function enableKeys(enabled: boolean) {
    keys.inert = !enabled;
  }

  show('piano');
  return { show, followKeys, enableKeys };
}
