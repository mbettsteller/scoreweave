import { de } from './locales/de';

export interface WrittenPitch {
  step: string;
  octave: number;
  accidental?: 'flat';
}

export function languageFor(locale: string) {
  return locale.toLowerCase().split('-')[0] === 'de' ? 'de' : 'en';
}

export function pitchLetter(
  pitch: Pick<WrittenPitch, 'step' | 'accidental'>,
  locale: string,
) {
  if (pitch.step === 'B' && languageFor(locale) === 'de') {
    return pitch.accidental === 'flat' ? de.bFlat : de.bNatural;
  }
  return pitch.step + (pitch.accidental === 'flat' ? '♭' : '');
}

export function pitchName(pitch: WrittenPitch, locale: string) {
  return pitchLetter(pitch, locale) + pitch.octave;
}
