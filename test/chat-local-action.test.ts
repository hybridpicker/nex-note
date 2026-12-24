import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfirmation, readLocalChatAction } from '../lib/chat-local-action.ts';

test('a step back or forward is understood in five languages, and only when nothing else is said', () => {
  for (const message of ['undo', 'Undo that!', 'mach das rückgängig', 'Rückgängig', 'bitte rückgängig machen', 'nimm das zurück', 'annule ça', 'deshazlo', '撤销', 'einen Schritt zurück']) assert.equal(readLocalChatAction(message), 'undo', message);
  for (const message of ['redo', 'wiederherstellen', 'rétablir', 'rehacer', '重做']) assert.equal(readLocalChatAction(message), 'redo', message);
  for (const message of ['undo the repeat in bar 3', 'wiederholen', 'wiederhole Takt 3', 'das ist zurückhaltend', 'zurück zum Anfang in Takt 8', 'wie mache ich das rückgängig?', 'go back to C major', 'I deleted the wrong thing']) assert.equal(readLocalChatAction(message), null, message);
});

test('yes and no to a suggestion', () => {
  for (const message of ['yes', 'Ja, bitte!', 'übernehmen', 'oui', 'sí', '好的', 'OK.']) assert.equal(readConfirmation(message), 'confirm', message);
  for (const message of ['no', 'Nein danke', 'annuler', 'cancelar', '取消']) assert.equal(readConfirmation(message), 'cancel', message);
  for (const message of ['ja, aber leiser', 'no dynamics please', 'ok und jetzt Tempo 90']) assert.equal(readConfirmation(message), null, message);
});
