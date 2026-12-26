import { execFileSync } from 'node:child_process';
import {
  readdirSync,
  readFileSync,
} from 'node:fs';
import {
  dirname,
  join,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  describe,
  expect,
  it,
} from 'vitest';

const SRC = dirname(fileURLToPath(import.meta.url));

const sourceFiles = (dir: string): string[] => readdirSync(
  dir,
  { withFileTypes: true },
).flatMap((entry) => {
  const path = join(
    dir,
    entry.name,
  );
  if (entry.isDirectory()) {
    return sourceFiles(path);
  }
  return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.d.ts') ? [path] : [];
});

function defaultImports(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(
      file,
      'utf8',
    ),
    ts.ScriptTarget.Latest,
  );
  return source.statements.flatMap((statement) => {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      return [];
    }
    const clause = statement.importClause;
    const specifier = statement.moduleSpecifier.text;
    const isLibrary = !specifier.startsWith('.') && !specifier.startsWith('@/') && !specifier.startsWith('node:');
    return clause?.name !== undefined && !clause.isTypeOnly && isLibrary ? [specifier] : [];
  });
}

// Run by Node itself: vitest resolves the default export of such a module, Node does not.
const FIND_WRAPPED = `
const wrapped = [];
for (const specifier of JSON.parse(process.argv[1])) {
  const { default: value } = await import(specifier);
  if (typeof value === 'object' && value !== null && 'default' in value) {
    wrapped.push(specifier);
  }
}
console.log(JSON.stringify(wrapped));
`;

describe(
  'default imports of libraries',
  () => {
    it(
      'are the library\'s default export in Node, not an object that wraps it',
      () => {
        const specifiers = [...new Set(sourceFiles(SRC).flatMap(defaultImports))].sort();
        expect(specifiers).toContain('parse-duration');
        const wrapped: unknown = JSON.parse(execFileSync(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            FIND_WRAPPED,
            JSON.stringify(specifiers),
          ],
          {
            cwd: SRC,
            encoding: 'utf8',
          },
        ));
        expect(wrapped).toEqual([]);
      },
    );
  },
);
