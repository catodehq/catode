import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  listToYaml,
  parseList,
  parseMapping,
} from './yaml';

describe(
  'parseList',
  () => {
    it(
      'takes a list',
      () => {
        expect(parseList(
          '- outputs:refresh:\n    output: main\n',
          'Steps',
        )).toEqual({
          ok: true,
          value: [{ 'outputs:refresh': { output: 'main' } }],
        });
      },
    );

    it(
      'reads empty text as unset',
      () => {
        expect(parseList(
          '  ',
          'Steps',
        )).toEqual({
          ok: true,
          value: undefined,
        });
      },
    );

    it(
      'refuses a mapping',
      () => {
        expect(parseList(
          'output: main',
          'Steps',
        )).toEqual({
          ok: false,
          error: 'Steps must be a list',
        });
      },
    );

    it(
      'reads back what listToYaml wrote, an empty list included',
      () => {
        const steps = [{ 'scripts:sleep': { duration: '30s' } }];
        expect(parseList(
          listToYaml(steps),
          'Steps',
        )).toEqual({
          ok: true,
          value: steps,
        });
        expect(parseList(
          listToYaml([]),
          'Steps',
        )).toEqual({
          ok: true,
          value: [],
        });
      },
    );
  },
);

describe(
  'parseMapping',
  () => {
    it(
      'refuses a list',
      () => {
        expect(parseMapping(
          '- a',
          'Variables',
        )).toEqual({
          ok: false,
          error: 'Variables must be a mapping of keys to values',
        });
      },
    );
  },
);
