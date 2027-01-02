import {
  describe,
  expect,
  it,
} from 'vitest';
import type { ResourceDescription } from '@/api/types';
import {
  pagedResources,
  pageSlices,
} from './pages';

const base = {
  plugin: 'acme',
  slice: 'rooms',
};

describe(
  'pagedResources',
  () => {
    it(
      'keeps the collections that asked for a page, in the order of the listing',
      () => {
        const all: ResourceDescription[] = [
          {
            ...base,
            name: 'building',
            kind: 'singleton',
          },
          {
            ...base,
            name: 'rooms',
            kind: 'collection',
            key: 'name',
            actions: [],
            computed: [],
            page: {
              label: 'Rooms',
              noun: 'room',
            },
          },
          {
            ...base,
            name: 'keys',
            kind: 'collection',
            key: 'id',
            actions: [],
            computed: [],
          },
          {
            ...base,
            name: 'doors',
            kind: 'collection',
            key: 'name',
            actions: [],
            computed: [],
            page: {
              label: 'Doors',
              noun: 'door',
            },
          },
        ];
        expect(pagedResources(all).map((resource) => resource.name)).toEqual([
          'rooms',
          'doors',
        ]);
      },
    );

    it(
      'is empty while the listing has not arrived',
      () => {
        expect(pagedResources(undefined)).toEqual([]);
      },
    );
  },
);

describe(
  'pageSlices',
  () => {
    const rooms = {
      ...base,
      name: 'rooms',
      kind: 'collection' as const,
      key: 'name',
      actions: [],
    };

    it(
      'is the slice of the resource for one without computed fields',
      () => {
        expect(pageSlices({
          ...rooms,
          computed: [],
        })).toEqual(['rooms']);
      },
    );

    it(
      'adds the slices the computed fields are read from, each once',
      () => {
        expect(pageSlices({
          ...rooms,
          computed: [
            {
              name: 'code',
              slices: [
                'door-codes',
                'rooms',
              ],
            },
            {
              name: 'address',
              slices: [
                'door-codes',
                'addresses',
              ],
            },
          ],
        })).toEqual([
          'rooms',
          'door-codes',
          'addresses',
        ]);
      },
    );
  },
);
