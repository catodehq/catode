import {
  describe,
  expect,
  it,
} from 'vitest';
import { nextElementOrder } from './elementOrder';

describe(
  'nextElementOrder',
  () => {
    it(
      'puts new names after the ones that stay, whatever their spelling',
      () => {
        expect(nextElementOrder(
          ['main'],
          [
            'a-top',
            'main',
            'z-top',
          ],
        )).toEqual([
          'main',
          'a-top',
          'z-top',
        ]);
      },
    );

    it(
      'drops a name that is gone and keeps the order of the rest',
      () => {
        expect(nextElementOrder(
          [
            'main',
            'a-top',
            'z-top',
          ],
          [
            'z-top',
            'main',
          ],
        )).toEqual([
          'main',
          'z-top',
        ]);
      },
    );

    it(
      'puts a name that was gone and came back at the end',
      () => {
        const without = nextElementOrder(
          [
            'main',
            'side',
          ],
          ['side'],
        );

        expect(nextElementOrder(
          without,
          [
            'main',
            'side',
          ],
        )).toEqual([
          'side',
          'main',
        ]);
      },
    );
  },
);
