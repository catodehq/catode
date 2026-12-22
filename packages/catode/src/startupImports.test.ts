import {
  existsSync,
  readFileSync,
} from 'node:fs';
import {
  dirname,
  join,
  relative,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  describe,
  expect,
  it,
} from 'vitest';

const STARTUP_LIBRARIES = [
  'chrono-node/en',
  'croner',
  'immer',
  'ipaddr.js',
  'parse-duration',
  'pino',
  'pino-pretty',
  'semver/functions/satisfies.js',
  'yargs',
  'yargs/helpers',
  'zod',
];

const SRC = dirname(fileURLToPath(import.meta.url));
const ENTRY = join(
  SRC,
  'main.ts',
);

function staticValueImports(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(
      file,
      'utf8',
    ),
    ts.ScriptTarget.Latest,
  );
  const specifiers: string[] = [];
  for (const statement of source.statements) {
    const isImport = ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly !== true;
    const isReExport = ts.isExportDeclaration(statement) && !statement.isTypeOnly;
    if (!isImport && !isReExport) {
      continue;
    }
    const specifier = statement.moduleSpecifier;
    if (specifier !== undefined && ts.isStringLiteral(specifier)) {
      specifiers.push(specifier.text);
    }
  }
  return specifiers;
}

function sourceFile(
  specifier: string,
  importer: string,
): string | null {
  const base = specifier.startsWith('@/')
    ? join(
        SRC,
        specifier.slice(2),
      )
    : specifier.startsWith('.')
      ? join(
          dirname(importer),
          specifier,
        )
      : null;
  if (base === null) {
    return null;
  }
  const candidates = [
    base,
    `${base}.ts`,
    join(
      base,
      'index.ts',
    ),
  ];
  return candidates.find((path) => path.endsWith('.ts') && existsSync(path)) ?? null;
}

function librariesLoadedAtStartup(): Map<string, string> {
  const importedBy = new Map<string, string | null>([
    [
      ENTRY,
      null,
    ],
  ]);
  const libraries = new Map<string, string>();
  const queue = [ENTRY];
  for (const file of queue) {
    for (const specifier of staticValueImports(file)) {
      if (specifier.startsWith('node:')) {
        continue;
      }
      const isLocal = specifier.startsWith('@/') || specifier.startsWith('.');
      if (!isLocal) {
        if (!libraries.has(specifier)) {
          libraries.set(
            specifier,
            importChain(
              file,
              importedBy,
            ),
          );
        }
        continue;
      }
      const target = sourceFile(
        specifier,
        file,
      );
      if (target !== null && !importedBy.has(target)) {
        importedBy.set(
          target,
          file,
        );
        queue.push(target);
      }
    }
  }
  return libraries;
}

function importChain(
  file: string,
  importedBy: Map<string, string | null>,
): string {
  const chain: string[] = [];
  for (let current: string | null = file; current !== null; current = importedBy.get(current) ?? null) {
    chain.unshift(relative(
      SRC,
      current,
    ));
  }
  return chain.join(' → ');
}

describe(
  'what every catode command loads before it knows what was asked',
  () => {
    const loaded = librariesLoadedAtStartup();

    it(
      'loads no library beyond STARTUP_LIBRARIES — one that only a running gateway needs belongs in the plugin\'s runtime.ts',
      () => {
        const unexpected = [...loaded]
          .filter(([specifier]) => !STARTUP_LIBRARIES.includes(specifier))
          .map(([
            specifier,
            chain,
          ]) => `${specifier} via ${chain}`);
        expect(unexpected).toEqual([]);
      },
    );

    it(
      'lists nothing in STARTUP_LIBRARIES that is no longer loaded',
      () => {
        expect(STARTUP_LIBRARIES.filter((specifier) => !loaded.has(specifier))).toEqual([]);
      },
    );
  },
);
