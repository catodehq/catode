import {
  readdirSync,
  readFileSync,
} from 'node:fs';
import {
  dirname,
  join,
  relative,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  describe,
  expect,
  it,
} from 'vitest';

const SRC = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
);

const TAILWIND_PALETTE = [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
  'white',
  'black',
];

const COLOUR_UTILITIES = [
  'bg',
  'text',
  'border',
  'outline',
  'ring',
  'fill',
  'stroke',
  'divide',
  'accent',
  'caret',
  'decoration',
  'shadow',
  'from',
  'via',
  'to',
  'placeholder',
];

const PALETTE_CLASS = new RegExp(
  `(?<![\\w-])(?:${COLOUR_UTILITIES.join('|')})-(?:${TAILWIND_PALETTE.join('|')})(?![a-z])[\\w/-]*`,
  'g',
);

const OTHER_VIEWPORT_VARIANT = /(?<![\w@/-])(?:(?:max-|min-)?(?:sm|lg|xl|\dxl)|max-md|(?:max|min)-\[[^\]]+\]):(?=[\w@[!-])/g;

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
  return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : [];
});

const matchesIn = (pattern: RegExp): string[] => sourceFiles(SRC).flatMap((file) => (readFileSync(
  file,
  'utf8',
).match(pattern) ?? []).map((name) => `${relative(
  SRC,
  file,
)}: ${name}`));

describe(
  'colour tokens',
  () => {
    it(
      'switches the Tailwind palette off, so only the tokens in index.css exist',
      () => {
        const css = readFileSync(
          join(
            SRC,
            'index.css',
          ),
          'utf8',
        );
        expect(css).toContain('--color-*: initial;');
      },
    );

    it(
      'uses no Tailwind palette colour, which would render as nothing',
      () => {
        expect(matchesIn(PALETTE_CLASS)).toEqual([]);
      },
    );
  },
);

describe(
  'breakpoints',
  () => {
    it(
      'keys nothing on the viewport except md, which switches sidebar and tab bar',
      () => {
        expect(matchesIn(OTHER_VIEWPORT_VARIANT)).toEqual([]);
      },
    );

    it(
      'recognises viewport variants and leaves container variants alone',
      () => {
        const variantsIn = (classes: string): string[] => classes.match(OTHER_VIEWPORT_VARIANT) ?? [];
        expect(variantsIn('sm:flex xl:grid-cols-3 2xl:p-8 max-md:hidden min-[900px]:flex')).toEqual([
          'sm:',
          'xl:',
          '2xl:',
          'max-md:',
          'min-[900px]:',
        ]);
        expect(variantsIn('md:flex @3xl:flex-row @3xl/panes:w-80 @max-md:hidden')).toEqual([]);
        expect(variantsIn('size: { sm: `h-8`, lg: `h-11` }')).toEqual([]);
      },
    );
  },
);
