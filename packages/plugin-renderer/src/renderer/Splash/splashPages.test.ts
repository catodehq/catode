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
      'lists the web UI before the documentation',
      () => {
        expect(namesOf(splashPages({
          'docs:site': address('docs:site'),
          'webui:ui': address('webui:ui'),
        }))).toEqual([
          'webui:ui',
          'docs:site',
        ]);
      },
    );

    it(
      'lists every other page after those two, by name',
      () => {
        expect(namesOf(splashPages({
          'b:page': address('b:page'),
          'docs:site': address('docs:site'),
          'a:page': address('a:page'),
        }))).toEqual([
          'docs:site',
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
