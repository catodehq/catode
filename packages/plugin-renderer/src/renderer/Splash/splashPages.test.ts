import {
  describe,
  expect,
  it,
} from 'vitest';
import type { Address } from '@catode/catode/wire';
import { splashPages } from './splashPages';

const address = (
  name: string,
  fields: Partial<Address> = {},
): Address => ({
  name,
  title: name,
  protocol: 'http',
  host: '127.0.0.1',
  port: 5041,
  ui: true,
  order: 0,
  provider: name.split(':')[0] ?? name,
  url: 'http://127.0.0.1:5041',
  localOnly: true,
  ...fields,
});

const namesOf = (addresses: Address[]): string[] => addresses.map(({ name }) => name);

describe(
  'splashPages',
  () => {
    it(
      'lists a lower order first, whatever the names are',
      () => {
        expect(namesOf(splashPages({
          'docs:site': address(
            'docs:site',
            { order: 1 },
          ),
          'webui:ui': address('webui:ui'),
        }))).toEqual([
          'webui:ui',
          'docs:site',
        ]);
      },
    );

    it(
      'lists entries of one order by name',
      () => {
        expect(namesOf(splashPages({
          'b:page': address('b:page'),
          'a:page': address('a:page'),
        }))).toEqual([
          'a:page',
          'b:page',
        ]);
      },
    );

    it(
      'leaves out an address that is not a page for a person',
      () => {
        expect(namesOf(splashPages({
          'rest-api:api': address(
            'rest-api:api',
            { ui: false },
          ),
          'webui:ui': address('webui:ui'),
        }))).toEqual(['webui:ui']);
      },
    );
  },
);
