import {
  describe,
  expect,
  it,
} from 'vitest';
import { rankByOrder } from './rankByOrder';

describe(
  'rankByOrder',
  () => {
    it(
      'ranks by order and then by name',
      () => {
        expect(rankByOrder([
          {
            name: 'notifications:toasts',
            order: 5,
          },
          {
            name: 'pairing:code',
            order: 0,
          },
          {
            name: 'badge:name',
            order: 0,
          },
          {
            name: 'lock:backdrop',
            order: -1,
          },
        ])).toEqual({
          'lock:backdrop': 0,
          'badge:name': 1,
          'pairing:code': 2,
          'notifications:toasts': 3,
        });
      },
    );

    it(
      'leaves the entries it was given in their order',
      () => {
        const entries = [
          {
            name: 'b',
            order: 1,
          },
          {
            name: 'a',
            order: 0,
          },
        ];

        rankByOrder(entries);

        expect(entries.map(({ name }) => name)).toEqual([
          'b',
          'a',
        ]);
      },
    );
  },
);
