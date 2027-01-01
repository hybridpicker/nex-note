#!/usr/bin/env node

// Writes src/nex-note/agent/command-fields.json: the fields of every score command, read from its type. The agent
// interface tells a misspelled field by it. Run it after a change of a command; a test fails while the file is old.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const schema = path.join(root, 'src', 'shared', 'schemas', 'score-command.ts');
const target = path.join(root, 'src', 'nex-note', 'agent', 'command-fields.json');

export function readCommandFields() {
  const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent({ ...config, include: [], files: [schema] }, ts.sys, root);
  const program = ts.createProgram([schema], { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(schema);
  const alias = source.statements.find((node) => ts.isTypeAliasDeclaration(node) && node.name.text === 'ScoreCommand');
  const envelope = new Set(['type', 'schemaVersion', 'category', 'target', 'payload']);
  const fields = {};
  for (const member of checker.getTypeAtLocation(alias).types) {
    const type = checker.getTypeOfSymbolAtLocation(member.getProperty('type'), source);
    for (const name of (type.isUnion() ? type.types : [type]).map((entry) => entry.value)) {
      fields[name] ??= new Set();
      for (const property of member.getProperties()) if (!envelope.has(property.name)) fields[name].add(property.name);
    }
  }
  return Object.fromEntries(Object.keys(fields).sort().map((name) => [name, [...fields[name]].sort()]));
}

export const formatCommandFields = (fields) => `{\n${Object.entries(fields).map(([name, list]) => `  ${JSON.stringify(name)}: ${JSON.stringify(list)}`).join(',\n')}\n}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fields = readCommandFields();
  writeFileSync(target, formatCommandFields(fields));
  console.log(`Wrote the fields of ${Object.keys(fields).length} commands.`);
}
