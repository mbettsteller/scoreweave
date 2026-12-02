import { de } from './locales/de';

export interface WrittenPitch {
  step: string;
  octave: number;
  accidental?: 'flat' | 'sharp' | 'double-flat' | 'double-sharp';
}

const accidentalSymbol = { flat: '♭', sharp: '♯', 'double-flat': '𝄫', 'double-sharp': '𝄪' };

const accidentalToken = { flat: 'b', sharp: '#', 'double-flat': 'bb', 'double-sharp': '##' };

export function writtenPitchToken(pitch: WrittenPitch, octaveSeparator = '') {
  const accidental = pitch.accidental ? accidentalToken[pitch.accidental] : '';
  return `${pitch.step.toLowerCase()}${accidental}${octaveSeparator}${pitch.octave}`;
}

export function languageFor(locale: string) {
  return locale.toLowerCase().split('-')[0] === 'de' ? 'de' : 'en';
}

export function pitchLetter(
  pitch: Pick<WrittenPitch, 'step' | 'accidental'>,
  locale: string,
) {
  const germanB = pitch.step === 'B' && languageFor(locale) === 'de';
  if (germanB && pitch.accidental === 'flat') return de.bFlat;
  const step = germanB ? de.bNatural : pitch.step;
  return step + (pitch.accidental ? accidentalSymbol[pitch.accidental] : '');
}

export function pitchName(pitch: WrittenPitch, locale: string) {
  return pitchLetter(pitch, locale) + pitch.octave;
}
