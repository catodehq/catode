import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  patchFrom,
  rowBadge,
  searchText,
} from './entryText';

const nightly = {
  name: 'nightly',
  schedule: '0 3 * * *',
  enabled: false,
  command: { 'outputs:refresh': { output: 'Main' } },
};

describe(
  'searchText',
  () => {
    it(
      'holds an entry\'s values in lower case, nested ones included',
      () => {
        const text = searchText(nightly);
        expect(text).toContain('nightly');
        expect(text).toContain('0 3 * * *');
        expect(text).toContain('outputs:refresh');
        expect(text).toContain('main');
      },
    );

    it(
      'does not hold the entry\'s own field names',
      () => {
        expect(searchText(nightly)).not.toContain('schedule');
        expect(searchText(nightly)).not.toContain('enabled');
      },
    );
  },
);

describe(
  'rowBadge',
  () => {
    it(
      'shows the summary field, toned by whether the entry is enabled',
      () => {
        expect(rowBadge(
          nightly,
          'schedule',
        )).toEqual({
          text: '0 3 * * *',
          tone: 'off',
        });
        expect(rowBadge(
          {
            ...nightly,
            enabled: true,
          },
          'schedule',
        )).toEqual({
          text: '0 3 * * *',
          tone: 'on',
        });
      },
    );

    it(
      'says enabled or disabled when the resource names no summary field',
      () => {
        expect(rowBadge(
          { enabled: true },
          undefined,
        )).toEqual({
          text: 'enabled',
          tone: 'on',
        });
        expect(rowBadge(
          { enabled: false },
          undefined,
        )).toEqual({
          text: 'disabled',
          tone: 'off',
        });
      },
    );

    it(
      'falls back to enabled or disabled when the entry has no value in the summary field',
      () => {
        expect(rowBadge(
          { enabled: true },
          'schedule',
        )?.text).toBe('enabled');
      },
    );

    it(
      'is absent for an entry with neither',
      () => {
        expect(rowBadge(
          { name: 'attic' },
          undefined,
        )).toBeUndefined();
      },
    );

    it(
      'treats an entry without an enabled field as on',
      () => {
        expect(rowBadge(
          { floor: 3 },
          'floor',
        )).toEqual({
          text: '3',
          tone: 'on',
        });
      },
    );
  },
);

describe(
  'patchFrom',
  () => {
    const fields = [
      'name',
      'schedule',
      'description',
      'enabled',
    ];

    it(
      'holds every field of the form but the key',
      () => {
        expect(patchFrom(
          fields,
          'name',
          {
            name: 'nightly',
            schedule: '0 4 * * *',
            description: 'x',
            enabled: false,
          },
        )).toEqual({
          schedule: '0 4 * * *',
          description: 'x',
          enabled: false,
        });
      },
    );

    it(
      'holds null for a field the form left empty, so the gateway removes it or says it is required',
      () => {
        expect(patchFrom(
          fields,
          'name',
          {
            name: 'nightly',
            enabled: true,
          },
        )).toEqual({
          schedule: null,
          description: null,
          enabled: true,
        });
      },
    );

    it(
      'leaves out a value that is not a field of the form',
      () => {
        expect(patchFrom(
          ['name'],
          'name',
          {
            name: 'nightly',
            extra: 1,
          },
        )).toEqual({});
      },
    );
  },
);
