import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { provideChannels } from './provideChannels';
import { plugin as channelsPlugin } from './index';

describe(
  'channels:get',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-channels-get-' });
      await channelsPlugin.onRegister?.(harness.pluginContextFor('channels'));
      provideChannels(
        harness.pluginContextFor('acme'),
        [
          {
            name: 'menu',
            url: 'https://example.com/menu',
          },
        ],
      );
    });

    afterEach(() => harness.cleanup());

    it(
      'returns a channel by the name it is listed under',
      () => {
        expect(harness.queries.read(
          'channels:get',
          { name: 'acme:menu' },
        )).toMatchObject({
          name: 'acme:menu',
          provider: 'acme',
          url: 'https://example.com/menu',
        });
      },
    );

    it(
      'returns undefined for a channel nobody provides',
      () => {
        expect(harness.queries.read(
          'channels:get',
          { name: 'menu' },
        )).toBeUndefined();
      },
    );

    it(
      'refuses a name that cannot be a channel',
      () => {
        expect(() => harness.queries.read(
          'channels:get',
          { name: 'a:b:c' },
        )).toThrow(/Invalid args for query 'channels:get': name: /);
      },
    );

    it(
      'declares the channels slice',
      () => {
        expect(harness.queries.describe().find((query) => query.name === 'channels:get')?.slices).toEqual(['channels']);
      },
    );
  },
);
