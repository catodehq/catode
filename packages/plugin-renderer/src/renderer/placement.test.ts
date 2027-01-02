import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  compareOrder,
  placeWithin,
  SCREEN,
} from './placement';

describe(
  'placeWithin',
  () => {
    it(
      'places a frame in percent of the frame around it',
      () => {
        const area = placeWithin(
          SCREEN,
          {
            frame: {
              x: 50,
              y: 0,
              width: 50,
              height: 100,
            },
          },
        );
        const inner = placeWithin(
          area,
          {
            frame: {
              x: 10,
              y: 20,
              width: 50,
              height: 50,
            },
          },
        );
        expect(inner.frame).toEqual({
          x: 55,
          y: 20,
          width: 25,
          height: 50,
        });
      },
    );

    it(
      'keeps the frame around it when the step has none',
      () => {
        const frame = {
          x: 1,
          y: 2,
          width: 3,
          height: 4,
        };
        const parent = {
          ...SCREEN,
          frame,
        };
        expect(placeWithin(
          parent,
          { order: [1] },
        ).frame).toEqual(frame);
      },
    );

    it(
      'appends the order of the step',
      () => {
        const layout = placeWithin(
          SCREEN,
          {
            order: [
              1,
              2,
            ],
          },
        );
        expect(placeWithin(
          layout,
          { order: [0] },
        ).order).toEqual([
          1,
          2,
          0,
        ]);
      },
    );

    it(
      'stays hidden inside a hidden scope',
      () => {
        const hidden = placeWithin(
          SCREEN,
          { hidden: true },
        );
        expect(placeWithin(
          hidden,
          { hidden: false },
        ).hidden).toBe(true);
        expect(placeWithin(
          SCREEN,
          {},
        ).hidden).toBe(false);
      },
    );
  },
);

describe(
  'compareOrder',
  () => {
    it(
      'compares element by element',
      () => {
        expect(compareOrder(
          [
            1,
            5,
          ],
          [
            3,
            0,
          ],
        )).toBeLessThan(0);
        expect(compareOrder(
          [
            1,
            2,
            1,
          ],
          [
            1,
            2,
            0,
          ],
        )).toBeGreaterThan(0);
      },
    );

    it(
      'puts an order below the ones that start with it',
      () => {
        expect(compareOrder(
          [
            1,
            0,
            0,
          ],
          [
            1,
            0,
            0,
            2,
          ],
        )).toBeLessThan(0);
      },
    );

    it(
      'is 0 for equal orders',
      () => {
        expect(compareOrder(
          [
            4,
            1,
          ],
          [
            4,
            1,
          ],
        )).toBe(0);
      },
    );
  },
);
