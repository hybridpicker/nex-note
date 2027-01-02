import assert from 'node:assert/strict';
import test from 'node:test';

import { TEXTS } from '../electron/app-texts.cjs';
import { TRANSLATION_KEYS, translate } from '../lib/i18n';
import { MESSAGE_TEXTS } from '../lib/message-texts';

/*
 * WF33 of docs/first-class-editor-ledger.md: texts that were typed without accents ("Zoom arriere"). The words are those the
 * app uses and that do not exist without the accent; every Spanish noun in -ción and -sión has one.
 */
const WITHOUT_ACCENT = {
  fr: /\b(selections?|editions?|controles?|cles?|reperes?|portees?|arriere|debuts?|defilement|deuxieme|premiere|inserer|creer|apres|systemes?|paginee|apparait\w*|deja|tres|meme|etre|duree|melodie|armee|octavee|numero|tonalite|bibliotheque|parametres?|reessayez|a (la|le|\d+)|[aA]ller a|[dl] [aeiouhéê]\w+)\b/i,
  es: /\b(\w+[cs]ion|paginas?|compas|disenos?|despues|dinamic[ao]s?|(sub)?titulos?|musica|tambien|articulos?|numeros?|metronomo|armonia|melodia|teclas? rapidas?|codigos?|ultim[ao]s?|rapid[ao]s?|automatic[ao]s?|ningun|segun|ano|tamano|espanol|anadir)\b/i,
} as const;
const SHELL = TEXTS as unknown as Record<string, Record<string, string>>;

test('WF33: French and Spanish texts carry their accents', () => {
  for (const [locale, column] of [['fr', 1], ['es', 2]] as const) {
    const texts = [
      ...TRANSLATION_KEYS.map((key) => translate(locale, key)),
      ...Object.values(MESSAGE_TEXTS).map((row) => row[column]),
      ...Object.values(SHELL[locale]!),
    ];
    // JavaScript counts an accented letter as the edge of a word, so the letters are marked first.
    // A placeholder such as {version} is no word of the text.
    const plain = (text: string) => text.replace(/\{\w+\}/g, '').replace(/[À-ÿœ]/g, 'ø_');
    assert.deepEqual(texts.filter((text) => WITHOUT_ACCENT[locale].test(plain(text))), []);
  }
});
