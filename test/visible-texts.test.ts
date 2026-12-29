import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { SUPPORTED_LOCALES, TRANSLATION_KEYS, translate } from '../lib/i18n.tsx';
import { MESSAGE_TEXTS, translateMessage } from '../lib/message-texts.ts';

/*
 * WF21: no text of the editor may be written into the code in one language. A text a component writes itself comes from the
 * table in lib/i18n.tsx; a message made where no language is known has its English sentence in lib/message-texts.ts. These
 * tests read the sources, so a new text that is in neither fails here.
 */

const root = fileURLToPath(new URL('..', import.meta.url));

/** Not a window of the editor: the public site has its own texts, the benchmark is for developers, two parts are not mounted. */
const NOT_THE_EDITOR = /^components\/(site\/|BenchmarkPanel\.tsx|UploadZone\.tsx|RecentFiles\.tsx)/;

/** The same in every language: signs, names and examples of what to type. */
const SAME_EVERYWHERE = new Set([
  'pp', 'mp', 'mf', 'ff', 'fff', 'sfz', 'tr', '8va-', '8va+', 'Ped.', 'SL', 'PM', 'LR', 'Harm', 'Up', 'Dn', 'Bb',
  'Pianissimo', 'Piano', 'Mezzo piano', 'Mezzo forte', 'Forte', 'Fortissimo', 'Fortississimo', 'Sforzando',
  'TAB', 'MIDI', 'MIDI:', 'CC', 'CC {}', 'Nex Note', 'QWERTY', 'MusicXML', 'Cmaj7', 'esc', 'ms', 'dB', 'bpm', '(mm)', '{} ({} × {} mm)', 'model:tag', 'nex-note', 'Claude Desktop',
  'http://localhost:11434', '.mxl', '.mid', '.wav', '.abc', '.nxn',
]);

/** Written for the code or a bug report, and not shown. */
const NOT_SHOWN = new Set([
  // Names of steps in the history.
  'Start repeat', 'End repeat', 'Ending 1', 'Ending 2', 'Remove start repeat', 'Remove ending', 'Insert measure', 'Delete measure', 'System break', 'Page break',
  'Clear selected measures', 'Layout cleanup', 'Benchmark apply',
  // Orders to the assistant.
  '/midi-reconstruct rebuild readable notation and layout after MIDI import', '/layout-cleanup tidy up the score layout',
  // The title of a bug report without one.
  'Bug report',
  // Goes to the console when neither the server nor the app can make the sound.
  'Client MIDI fallback failed.',
  // `label` of these lists is only their React key; `title` is shown.
  'Treble', 'Bass', 'Alto', 'Compact', 'Balanced', 'Roomy', 'Choir',
  // Which of two files is drawn.
  'engraved xml', 'source xml',
]);

const SHOWN_ATTRIBUTE = /^(title|aria-label|aria-description|aria-valuetext|aria-roledescription|placeholder|alt|label|description|hint|\w*(Label|Title|Hint|Message|Reason|Text|Placeholder))$/;
const SHOWN_PROPERTY = /^(label|title|description|hint|message|tooltip|heading|placeholder|disabledReason|subtitle|eyebrow|kicker)$/;
const SHOWN_NAME = /(Reason|Title|Label|Hint|Text|Message|Tooltip)$/;
const NAMING_FUNCTION = /^(format|describe|name)[A-Z]|(Label|Title|Reason|Text)$/;
const SHOWING_CALL = /^(set\w*(Status|Error|Message|Notice|Hint|Label)|alert|confirm|prompt|reject|fail)$/;

function sourcesIn(directory: string): string[] {
  return readdirSync(path.join(root, directory), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name)).map((name) => `${directory}/${name.replaceAll(path.sep, '/')}`).sort();
}

function parse(file: string) {
  return ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** What an expression can read as: every branch of a condition, and `{}` for a value that is not written here. */
function readings(node: ts.Expression): string[] {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return readings(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...readings(node.whenTrue), ...readings(node.whenFalse)];
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce<string[]>(
      (starts, span) => starts.flatMap((start) => readings(span.expression).map((value) => start + value + span.literal.text)),
      [node.head.text],
    );
  }
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    if (operator === ts.SyntaxKind.PlusToken) {
      const [left, right] = [readings(node.left), readings(node.right)];
      // A sum of numbers is one value.
      return String(left) === '{}' && String(right) === '{}' ? left : left.flatMap((start) => right.map((end) => start + end));
    }
    if (operator === ts.SyntaxKind.BarBarToken || operator === ts.SyntaxKind.QuestionQuestionToken) return [...readings(node.left), ...readings(node.right)];
    if (operator === ts.SyntaxKind.AmpersandAmpersandToken) return readings(node.right);
  }
  if (ts.isCallExpression(node)) {
    // `[…].filter(Boolean).join()` and `formatShortcutHint(…)` hand their texts on.
    if (ts.isPropertyAccessExpression(node.expression) && /^(filter|join)$/.test(node.expression.name.text)) return readings(node.expression.expression);
    if (/^(formatShortcutHint|selectionRequiredTitle|withShortcut)$/.test(node.expression.getText())) return readings(node.arguments[0]!);
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap((element) => (ts.isSpreadElement(element) ? [] : readings(element)));
  return ['{}'];
}

/** Words other than the names of keys. */
const isWords = (text: string) => /\p{L}{2,}/u.test(text.replaceAll('{}', '').replace(/\b(Cmd|Ctrl|Alt|Option|Shift|Arrow(Up|Down|Left|Right))\b/g, ''));
const isCode = (text: string) => /^@media |^[a-z][\w-]*([.-][\w-]+)*$/.test(text);

/** What the assistant and a bug report read, and the log of the entry grid. */
const FOR_THE_LOG = /Transcript|Debug|Codex|SemanticGrid|describeRenderableContainerSize|semanticAnchorLabel/;

/** The name of the function a statement stands in. */
function functionName(node: ts.Node): string {
  let at: ts.Node | undefined = node.parent;
  while (at && !ts.isFunctionLike(at)) at = at.parent;
  if (!at) return '';
  if (at.name) return at.name.getText();
  return at.parent && ts.isVariableDeclaration(at.parent) ? at.parent.name.getText() : '';
}

function shownTexts(file: string) {
  const source = parse(file);
  const found: Array<{ where: string; text: string }> = [];
  const add = (node: ts.Node, text: string) => found.push({ where: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, text: text.trim().replace(/\s+/g, ' ') });
  const addAll = (node: ts.Expression) => readings(node).filter((text) => !isCode(text.trim())).forEach((text) => add(node, text));
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) add(node, node.text);
    else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) addAll(node.expression);
    else if (ts.isJsxAttribute(node) && SHOWN_ATTRIBUTE.test(node.name.getText()) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) add(node, node.initializer.text);
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) addAll(node.initializer.expression);
    } else if (ts.isPropertyAssignment(node) && SHOWN_PROPERTY.test(node.name.getText())) {
      // A finding with a code or a kind goes to the log of the entry grid.
      const isFinding = node.name.getText() === 'message' && node.parent.properties.some((property) => /^(code|kind)$/.test(property.name?.getText() ?? ''));
      if (!isFinding) addAll(node.initializer);
    }
    else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && SHOWN_NAME.test(node.name.text) && node.initializer) addAll(node.initializer);
    else if (ts.isReturnStatement(node) && node.expression && NAMING_FUNCTION.test(functionName(node)) && !FOR_THE_LOG.test(functionName(node))) addAll(node.expression);
    else if (ts.isCallExpression(node) && SHOWING_CALL.test(node.expression.getText().split('.').pop()!)) node.arguments.forEach(addAll);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.filter(({ text }) => isWords(text));
}

const numbered = (text: string) => { let index = 0; return text.replaceAll('{}', () => `{${index++}}`); };
const hasMessage = (text: string) => Object.hasOwn(MESSAGE_TEXTS, numbered(text));

test('WF21: every text a window writes is in the table', () => {
  const files = [...sourcesIn('components'), ...sourcesIn('hooks')].filter((file) => !NOT_THE_EDITOR.test(file));
  assert.ok(files.length > 50);
  const keys = new Set<string>(TRANSLATION_KEYS);
  const missing = files.flatMap(shownTexts)
    .filter(({ text }) => !keys.has(text) && !SAME_EVERYWHERE.has(text) && !NOT_SHOWN.has(text) && !hasMessage(text));
  assert.deepEqual(missing.map(({ where, text }) => `${where} ${text}`), []);
});

/** Where the messages are made that the editor shows. The validation of a score is not among them: its findings go to the log. */
const MESSAGE_SOURCES = [
  'src/score-core/commands/core-command-executor.ts', 'src/score-core/beaming.ts', 'src/score-core/cross-staff.ts',
  'src/score-core/part-arrangement.ts', 'src/score-core/split-measure.ts', 'src/score-core/spread-staves.ts',
  'src/score-input/inline-entry.ts', 'hooks/useNoteEditor.ts', 'hooks/useMidiRecording.ts',
];

test('WF21: every message of the editor is in the table of messages', () => {
  const missing: string[] = [];
  let seen = 0;
  for (const file of MESSAGE_SOURCES) {
    const source = parse(file);
    const check = (node: ts.Expression, all: boolean) => {
      for (const text of readings(node)) {
        // A sentence for a reader begins with a capital, a quotation mark or a value, has words and ends like one.
        if (!isWords(text) || !(all || /^[A-Z"{].* .*[.!?…]$/s.test(text))) continue;
        seen += 1;
        if (!hasMessage(text)) missing.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${numbered(text)}`);
      }
    };
    const visit = (node: ts.Node) => {
      if (ts.isThrowStatement(node) || (ts.isCallExpression(node) && /^(console|dbg)\b/.test(node.expression.getText()))) return;
      // What an entry at the note will do is a phrase, not a sentence.
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'summary') return check(node.initializer, true);
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) return check(node, false);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.ok(seen > 120, `only ${seen} messages found`);
  assert.deepEqual([...new Set(missing)], []);
});

test('WF21: the names in the lists of instruments and templates are in the table of messages', () => {
  const missing: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && /^(name|family|category|description)$/.test(node.name.getText())) {
      missing.push(...readings(node.initializer).filter((text) => isWords(text) && translateMessage('zh', text) === text));
    }
    ts.forEachChild(node, visit);
  };
  visit(parse('lib/new-score.ts'));
  assert.deepEqual(missing, []);
});

test('WF21: a translation keeps the values of the English text', () => {
  const values = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((match) => match[0]).sort().filter((value, index, all) => value !== all[index - 1]);
  const wrong: string[] = [];
  for (const locale of SUPPORTED_LOCALES) {
    for (const key of TRANSLATION_KEYS) if (String(values(translate(locale, key))) !== String(values(translate('en', key)))) wrong.push(`${locale} ${key}`);
  }
  for (const [text, translations] of Object.entries(MESSAGE_TEXTS)) {
    if (translations.some((translation) => !translation.trim() || String(values(translation)) !== String(values(text)))) wrong.push(text);
  }
  assert.deepEqual(wrong, []);
});

test('WF21: messages are translated with the values in them, and what somebody typed stays', () => {
  assert.equal(translateMessage('de', 'Bar 12 would hold a note the tablature cannot play. Nothing was changed. Transpose the other way, or change the tuning first.').slice(0, 11), 'In Takt 12 ');
  assert.equal(translateMessage('de', 'Treble clef from bar 3'), 'Violinschlüssel ab Takt 3');
  assert.equal(translateMessage('fr', 'D major (2♯) from bar 3'), 'D majeur (2♯) à partir de la mesure 3');
  assert.equal(translateMessage('es', 'The selected dotted quarter duration cannot represent a 5:4 tuplet exactly.'), 'Este valor (negra, con puntillo) no se puede dividir con exactitud en un grupo 5:4.');
  assert.equal(translateMessage('de', 'Staff text "Nothing changed."'), 'Notenzeilentext „Nothing changed.“');
  assert.equal(translateMessage('zh', 'Guitar + TAB'), '吉他 + TAB');
  assert.equal(translateMessage('en', 'Nothing changed.'), 'Nothing changed.');
  // Already in the language, or unknown: as it came.
  assert.equal(translateMessage('de', 'Wähle zuerst Takte auf zwei oder mehr Notenzeilen aus.'), 'Wähle zuerst Takte auf zwei oder mehr Notenzeilen aus.');
  assert.equal(translateMessage('de', 'constructor'), 'constructor');
});
