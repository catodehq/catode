import {
  describe,
  expect,
  it,
} from 'vitest';
import type { NotificationsState } from '@catode/catode/wire';
import { stackNotifications } from './stackNotifications';

const notifications: NotificationsState = {
  menu: {
    id: 'menu',
    title: 'Lunch is served',
  },
  fire: {
    id: 'fire',
    title: 'Leave the building',
    emergency: true,
  },
  parking: {
    id: 'parking',
    title: 'Car park closes at 8',
    emergency: false,
  },
};

const ids = (
  emergency: boolean,
  locked: boolean,
): string[] => stackNotifications(
  notifications,
  {
    emergency,
    locked,
  },
).map(({ id }) => id);

describe(
  'stackNotifications',
  () => {
    it(
      'shows every notification in the stack above the layouts while unlocked',
      () => {
        expect(ids(
          false,
          false,
        )).toEqual([
          'menu',
          'fire',
          'parking',
        ]);
      },
    );

    it(
      'shows nothing in the emergency stack while unlocked',
      () => {
        expect(ids(
          true,
          false,
        )).toEqual([]);
      },
    );

    it(
      'shows the emergency notifications in the emergency stack while locked',
      () => {
        expect(ids(
          true,
          true,
        )).toEqual(['fire']);
      },
    );

    it(
      'leaves the rest in the stack above the layouts while locked',
      () => {
        expect(ids(
          false,
          true,
        )).toEqual([
          'menu',
          'parking',
        ]);
      },
    );
  },
);
