import {
  describe,
  expect,
  it,
} from 'vitest';
import { keepPlaces } from './places';

describe(
  'keepPlaces',
  () => {
    it(
      'puts new names after the ones that stay, whatever their spelling',
      () => {
        expect(keepPlaces(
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
        expect(keepPlaces(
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
        const without = keepPlaces(
          [
            'main',
            'side',
          ],
          ['side'],
        );

        expect(keepPlaces(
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
