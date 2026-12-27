import {
  describe,
  expect,
  it,
} from 'vitest';
import type { ResourceDescription } from '@/api/types';
import { pagedResources } from './pages';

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
          },
          {
            ...base,
            name: 'doors',
            kind: 'collection',
            key: 'name',
            actions: [],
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
