import type { en } from './locales/en';
import { tunePiano, type TuneInstrument } from './tune-instruments';
import type { VoiceSound } from './voice-sound';
import { listKeptVoices } from './voice-storage';

export function setupTuneInstrumentPicker(
  section: HTMLElement,
  { instrumentDemo, voiceSound }: typeof en,
  sessionVoice: () => VoiceSound | undefined,
  select: (instrument: TuneInstrument) => void,
) {
  const picker = section.querySelector('#tune-instruments')!;
  picker.querySelector('legend')!.textContent = instrumentDemo.instrument;
  const piano = picker.querySelector<HTMLInputElement>('[value="piano"]')!;
  const marimba = picker.querySelector<HTMLInputElement>('[value="marimba"]')!;
  const voice = picker.querySelector<HTMLInputElement>('[value="voice"]')!;
  const voiceLabel = voice.closest('label')!;
  let sound: VoiceSound | undefined;
  let current = tunePiano;
  let visit = 0;

  function change(instrument: TuneInstrument) {
    current = instrument;
    select(instrument);
  }

  piano.nextElementSibling!.textContent = instrumentDemo.piano;
  marimba.nextElementSibling!.textContent = instrumentDemo.marimba;
  voice.nextElementSibling!.textContent = voiceSound.instrument;
  piano.addEventListener('change', () => change(tunePiano));
  marimba.addEventListener('change', () => change({ name: 'marimba' }));
  voice.addEventListener('change', () => {
    if (sound) change({ name: 'voice', sound });
  });

  // `preferred` is the sound a melody read from code asks for; a voice that is not available leaves the piano.
  function open(preferred?: TuneInstrument['name']) {
    const opened = ++visit;
    piano.checked = true;
    change(tunePiano);
    if (preferred === 'marimba') {
      marimba.checked = true;
      change({ name: 'marimba' });
    }
    const chooseVoice = () => {
      voiceLabel.hidden = !sound;
      if (preferred === 'voice' && sound) {
        voice.checked = true;
        change({ name: 'voice', sound });
      }
    };
    sound = sessionVoice();
    chooseVoice();
    if (!sound) {
      void listKeptVoices().then(entries => {
        if (opened !== visit) return;
        sound = entries[0]?.sound;
        chooseVoice();
      }).catch(error => console.error('Kept Voice Sounds could not be loaded', error));
    }
  }

  function close() {
    visit++;
    sound = undefined;
  }

  return { open, close, selection: () => current };
}
