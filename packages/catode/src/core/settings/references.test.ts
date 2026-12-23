import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { channelRefSchema } from '@/schemas';

const schema = z.object({
  channel: channelRefSchema.optional().meta({ title: 'Channel' }),
  fallback: channelRefSchema.nullable().optional(),
  playlist: z.array(channelRefSchema).default([]),
  rooms: z.record(
    z.string(),
    z.object({ channel: channelRefSchema }),
  ).default({}),
  message: z.string().default(''),
});

describe(
  'settings that refer to a channel',
  () => {
    let harness: TestHarness;

    const registerChannels = (names: string[]) => harness.store.register<Record<string, unknown>>({
      name: 'channels',
      initialState: Object.fromEntries(names.map((name) => [
        name,
        {},
      ])),
      persistent: false,
      reducer: (state) => state,
    });

    const update = (patch: Record<string, unknown>) => harness.settings.update(
      'acme',
      patch,
    );

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-references-' });
      harness.settings.forPlugin('acme').register(schema);
    });

    afterEach(() => harness.cleanup());

    it(
      'declare it in their JSON Schema',
      () => {
        expect(harness.settings.describeJsonSchema()).toMatchObject({
          acme: {
            properties: {
              channel: {
                title: 'Channel',
                'x-reference': 'channels',
              },
            },
          },
        });
      },
    );

    it.each([
      [
        { channel: 'news' },
        undefined,
      ],
      [
        { channel: 'ghost' },
        ['channel'],
      ],
      [
        { channel: 'toString' },
        ['channel'],
      ],
      [
        { fallback: 'ghost' },
        ['fallback'],
      ],
      [
        {
          playlist: [
            'news',
            'ghost',
          ],
        },
        [
          'playlist',
          1,
        ],
      ],
      [
        { rooms: { lobby: { channel: 'ghost' } } },
        [
          'rooms',
          'lobby',
          'channel',
        ],
      ],
    ])(
      'takes %j with a problem at %j',
      async (
        patch,
        path,
      ) => {
        registerChannels(['news']);
        const outcome = await update(patch).then(
          () => undefined,
          (error: unknown) => error,
        );
        if (path === undefined) {
          expect(outcome).toBeUndefined();
          return;
        }
        expect(outcome).toMatchObject({
          name: 'SettingsInvalidError',
          cause: { issues: [{ path }] },
        });
        expect(harness.settings.get('acme')).toEqual({
          playlist: [],
          rooms: {},
          message: '',
        });
      },
    );

    it(
      'can be changed around a channel that is missing for now',
      async () => {
        registerChannels([]);
        harness.bus.emit(
          'settings:changed',
          {
            plugin: 'acme',
            previous: {},
            next: {
              channel: 'late:menu',
              playlist: [],
              rooms: {},
              message: '',
            },
          },
        );
        await update({
          channel: 'late:menu',
          message: 'hi',
        });
        expect(harness.settings.get('acme')).toMatchObject({
          channel: 'late:menu',
          message: 'hi',
        });
        await update({ channel: null });
        await expect(update({ channel: 'late:menu' })).rejects.toThrow(/channel: 'late:menu' does not exist in channels/);
      },
    );
  },
);
