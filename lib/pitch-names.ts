import type { Locale } from '@/lib/locales';

/*
 * The names of pitches as musicians of each language say them, and as MuseScore 4 shows them in its status bar
 * (share/locale/musescore_{de,fr,es,zh_CN}.ts, context "global"): B natural is H in German and Si in French and Spanish,
 * F sharp is Fis or Fa♯, E flat is Es or Mi♭. Chinese uses the letters. The keys A to G, chord symbols and the file do
 * not change with the language.
 */
const SIGNS: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const SYLLABLES: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

function germanName(step: string, alter: number) {
  if (step === 'B') return alter === -1 ? 'B' : alter < 0 ? `H${'es'.repeat(-alter)}` : `H${'is'.repeat(alter)}`;
  if (alter >= 0) return `${step}${'is'.repeat(alter)}`;
  // Es, Eses, As, Ases, but Des, Deses.
  return `${step}${step === 'E' || step === 'A' ? 's' : 'es'}${'es'.repeat(-alter - 1)}`;
}

/** "F♯", "Fis", "Fa♯". `showNatural` writes the natural sign of a note that has one, where the language uses signs. */
export function pitchName(locale: Locale, pitch: { step: string; alter: number }, options?: { showNatural?: boolean }) {
  const step = pitch.step.trim().toUpperCase();
  const alter = Math.max(-2, Math.min(2, Math.trunc(pitch.alter) || 0));
  const natural = alter === 0 && options?.showNatural ? '♮' : '';
  if (locale === 'de') return `${germanName(step, alter)}${natural}`;
  const name = locale === 'fr' || locale === 'es' ? (locale === 'fr' && step === 'D' ? 'Ré' : SYLLABLES[step] ?? step) : step;
  return `${name}${natural || SIGNS[alter]}`;
}

/** The name with its octave: "F♯5", "Fis5", "Fa♯5". */
export function pitchLabel(locale: Locale, pitch: { step: string; alter: number; octave: number }, options?: { showNatural?: boolean }) {
  return `${pitchName(locale, pitch, options)}${Math.trunc(pitch.octave)}`;
}
