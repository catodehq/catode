import {
  describe,
  expect,
  it,
} from 'vitest';
import type { Layout } from '@/api/types';
import { filterOptions } from '@/lib/filterOptions';
import {
  isUndisplayed,
  outputOptions,
} from '@/routes/layouts/outputOptions';

const outputs = [
  {
    name: 'main',
    channel: 'news',
  },
  {
    name: 'flash:main',
    channel: 'alert',
  },
  {
    name: 'bar',
    channel: 'menu',
  },
];

const layoutWith = (areaOutputs: Record<string, string>): Layout => ({
  name: 'split',
  visible: true,
  order: 0,
  areas: Object.fromEntries(Object.entries(areaOutputs).map(([
    key,
    output,
  ]) => [
    key,
    {
      x: 0,
      y: 0,
      width: 50,
      height: 100,
      output,
    },
  ])),
});

describe(
  'outputOptions',
  () => {
    it(
      'offers the output named like the area first, then existing outputs, then names other areas use',
      () => {
        expect(outputOptions(
          'left',
          {
            outputs,
            layouts: [
              layoutWith({
                a: 'ticker',
                b: 'main',
                c: 'flash:main',
              }),
            ],
            otherAreaOutputs: [
              'right',
              '',
            ],
          },
        )).toEqual([
          {
            value: '',
            label: 'Same as area name (left)',
            note: 'nothing displayed yet',
          },
          {
            value: 'bar',
            note: 'menu',
          },
          {
            value: 'main',
            note: 'news',
          },
          {
            value: 'right',
            note: 'nothing displayed yet',
          },
          {
            value: 'ticker',
            note: 'nothing displayed yet',
          },
        ]);
      },
    );

    it(
      'lists the output named like the area once, with the channel it shows',
      () => {
        expect(outputOptions(
          ' main ',
          {
            outputs,
            layouts: [layoutWith({ main: 'main' })],
            otherAreaOutputs: [],
          },
        )).toEqual([
          {
            value: '',
            label: 'Same as area name (main)',
            note: 'news',
          },
          {
            value: 'bar',
            note: 'menu',
          },
        ]);
      },
    );

    it(
      'does not name an area that has no name yet',
      () => {
        expect(outputOptions(
          '',
          {
            outputs: [],
            layouts: [],
            otherAreaOutputs: [],
          },
        )).toEqual([
          {
            value: '',
            label: 'Same as area name',
          },
        ]);
      },
    );
  },
);

describe(
  'isUndisplayed',
  () => {
    it(
      'is true only for a named output that is not in the list and is not a flash entry',
      () => {
        expect(isUndisplayed(
          'ticker',
          outputs,
        )).toBe(true);
        expect(isUndisplayed(
          'main',
          outputs,
        )).toBe(false);
        expect(isUndisplayed(
          'flash:ticker',
          outputs,
        )).toBe(false);
        expect(isUndisplayed(
          '',
          outputs,
        )).toBe(false);
      },
    );
  },
);

describe(
  'filterOptions',
  () => {
    const options = [
      {
        value: '',
        label: 'Same as area name (left)',
      },
      { value: 'Main' },
      { value: 'bar' },
    ];

    it(
      'returns every option for an empty query',
      () => {
        expect(filterOptions(
          options,
          '  ',
        )).toEqual(options);
      },
    );

    it(
      'matches the value or the label, ignoring case',
      () => {
        expect(filterOptions(
          options,
          'ma',
        ).map((option) => option.value)).toEqual(['Main']);
        expect(filterOptions(
          options,
          'area',
        ).map((option) => option.value)).toEqual(['']);
      },
    );
  },
);
