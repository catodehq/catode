import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  codeLanguage,
  fieldKind,
  unwrapNullable,
} from './jsonSchema';

describe(
  'fieldKind',
  () => {
    it(
      'is a code field for a string that says what kind of text it holds',
      () => {
        const css = {
          type: 'string',
          contentMediaType: 'text/css',
        };
        expect(fieldKind(css)).toBe('code');
        expect(codeLanguage(css)).toBe('css');
        expect(codeLanguage({
          type: 'string',
          contentMediaType: 'text/javascript',
        })).toBe('js');
      },
    );

    it(
      'is a plain string for a kind of text the editor has no language for',
      () => {
        expect(fieldKind({
          type: 'string',
          contentMediaType: 'text/x-brainfuck',
        })).toBe('string');
      },
    );

    it(
      'is a channel picker for a reference to channels, whatever else the field says',
      () => {
        expect(fieldKind({
          type: 'string',
          'x-reference': 'channels',
          contentMediaType: 'text/css',
        })).toBe('channel');
      },
    );

    it(
      'reads a field that may be null as the field it otherwise is',
      () => {
        expect(fieldKind(unwrapNullable({
          anyOf: [
            {
              type: 'string',
              contentMediaType: 'text/css',
              title: 'CSS',
            },
            { type: 'null' },
          ],
        }))).toBe('code');
      },
    );
  },
);
