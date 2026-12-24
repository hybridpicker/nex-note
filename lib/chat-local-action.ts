/*
 * What the assistant panel answers itself, before anything is sent: a step back, a step forward, and yes or
 * no to a suggestion. The whole message has to say it; "undo the repeat in bar 3" is a request like any other.
 */

const plain = (message: string) => message.toLocaleLowerCase('de-AT')
  .replace(/(?<![\p{L}])(?:bitte|please|pls|s['’]il (?:vous|te) pla[iî]t|stp|svp|por favor)(?![\p{L}])|请/gu, ' ')
  .replace(/[.!。！,]+/gu, ' ').replace(/\s+/g, ' ').trim();

const UNDO = /^(?:(?:make that )?undo(?: (?:that|this|it|the last (?:change|step)|last change))?|revert(?: (?:that|this|it))?|go back|take (?:that|it) back|(?:(?:mach|mache|nimm) (?:das|es|die letzte änderung|den letzten schritt) )?(?:wieder )?(?:rückgängig|zurück)(?: machen)?|(?:das |letzte änderung |letzten schritt )(?:wieder )?rückgängig(?: machen)?|(?:einen )?schritt zurück|annuler?(?: (?:ça|cela|la dernière modification))?|reviens en arrière|deshacer|deshaz(?:lo)?(?: (?:eso|el último cambio))?|撤销|撤回|撤销(?:上一步|刚才的修改))$/u;
const REDO = /^(?:redo(?: (?:that|this|it))?|do that again|wiederherstellen|(?:mach |mache )?(?:das |es )?(?:doch )?wieder her|rétablir|rétablis(?: (?:ça|cela))?|rehacer|rehaz(?:lo)?|重做|恢复)$/u;
const YES = new Set(['apply', 'apply it', 'confirm', 'yes', 'ok', 'okay', 'go ahead', 'do it', 'weiter', 'anwenden', 'übernehmen', 'bestätigen', 'ja', 'passt', 'mach das', 'oui', 'd’accord', "d'accord", 'appliquer', 'applique', 'sí', 'si', 'vale', 'aplicar', 'aplica', '好', '好的', '是', '应用', '确认']);
const NO = new Set(['cancel', 'stop', 'no', 'no thanks', 'discard', 'nein', 'nein danke', 'abbrechen', 'verwerfen', 'lieber nicht', 'non', 'annuler', 'cancelar', 'descartar', '不', '不要', '取消']);

export function readLocalChatAction(message: string): 'undo' | 'redo' | null {
  const text = plain(message);
  return UNDO.test(text) ? 'undo' : REDO.test(text) ? 'redo' : null;
}

/** Only asked while a suggestion waits, so "annuler" means the suggestion then. */
export function readConfirmation(message: string): 'confirm' | 'cancel' | null {
  const text = plain(message);
  return YES.has(text) ? 'confirm' : NO.has(text) ? 'cancel' : null;
}
