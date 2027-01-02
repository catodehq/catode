import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  computedRows,
  nameLabel,
  patchFrom,
  rowBadges,
  rowText,
  searchText,
  storedPart,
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

const schema = {
  properties: {
    schedule: { title: 'Schedule' },
    enabled: { title: 'Enabled' },
    description: { title: 'Description' },
  },
};

describe(
  'rowText',
  () => {
    it(
      'is the value of the field the page names',
      () => {
        expect(rowText(
          {
            ...nightly,
            description: 'Every night',
          },
          'description',
        )).toBe('Every night');
      },
    );

    it(
      'is absent when the entry has nothing in that field',
      () => {
        expect(rowText(
          nightly,
          'description',
        )).toBeUndefined();
        expect(rowText(
          {
            ...nightly,
            description: '',
          },
          'description',
        )).toBeUndefined();
      },
    );
  },
);

describe(
  'rowBadges',
  () => {
    it(
      'shows a value as it is and a boolean as the title of its field, in the order the page names them',
      () => {
        expect(rowBadges(
          {
            ...nightly,
            enabled: true,
          },
          [
            'schedule',
            'enabled',
          ],
          schema,
        )).toEqual([
          {
            text: '0 3 * * *',
            tone: 'off',
          },
          {
            text: 'enabled',
            tone: 'on',
          },
        ]);
      },
    );

    it(
      'says not and the title for a boolean that is false',
      () => {
        expect(rowBadges(
          nightly,
          ['enabled'],
          schema,
        )).toEqual([
          {
            text: 'not enabled',
            tone: 'off',
          },
        ]);
      },
    );

    it(
      'uses the field\'s name when the schema gives it no title',
      () => {
        expect(rowBadges(
          { open: true },
          ['open'],
          {},
        )).toEqual([
          {
            text: 'open',
            tone: 'on',
          },
        ]);
      },
    );

    it(
      'leaves out a field the entry has no value in, and shows none when the page names none',
      () => {
        expect(rowBadges(
          { name: 'attic' },
          [
            'schedule',
            'enabled',
          ],
          schema,
        )).toEqual([]);
        expect(rowBadges(
          nightly,
          [],
          schema,
        )).toEqual([]);
      },
    );

    it(
      'shows a number as text',
      () => {
        expect(rowBadges(
          { floor: 3 },
          ['floor'],
          {},
        )).toEqual([
          {
            text: '3',
            tone: 'off',
          },
        ]);
      },
    );
  },
);

describe(
  'patchFrom',
  () => {
    const fields = [
      'schedule',
      'description',
      'enabled',
    ];

    it(
      'holds every field a patch takes',
      () => {
        expect(patchFrom(
          fields,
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
  },
);

describe(
  'computed fields',
  () => {
    const computed = [
      {
        name: 'address',
        description: 'Where the webhook is called',
        slices: ['webhook-tokens'],
      },
      {
        name: 'last-caller',
        slices: [],
      },
      {
        name: 'limits',
        slices: [],
      },
    ];
    const hook = {
      name: 'doorbell',
      enabled: true,
      address: 'http://192.0.2.7:5040/api/v1/webhooks/doorbell/trigger/abc',
      limits: {
        perMinute: 6,
        hosts: ['192.0.2.9'],
      },
    };

    it(
      'are one row per field the entry has a value in, in the order of the resource',
      () => {
        expect(computedRows(
          hook,
          computed,
        )).toEqual([
          {
            label: 'Address',
            text: 'http://192.0.2.7:5040/api/v1/webhooks/doorbell/trigger/abc',
            description: 'Where the webhook is called',
          },
          {
            label: 'Limits',
            text: 'perMinute: 6\nhosts:\n  - 192.0.2.9',
          },
        ]);
      },
    );

    it(
      'are no rows for an entry that has none of them',
      () => {
        expect(computedRows(
          {
            name: 'doorbell',
            enabled: true,
          },
          computed,
        )).toEqual([]);
      },
    );

    it(
      'are left out of the stored part of an entry',
      () => {
        expect(storedPart(
          hook,
          computed,
        )).toEqual({
          name: 'doorbell',
          enabled: true,
        });
      },
    );

    it(
      'are labelled by their name, dashes as spaces',
      () => {
        expect(nameLabel('last-caller')).toBe('Last caller');
      },
    );
  },
);
