import {
  describe,
  expect,
  it,
} from 'vitest';
import { isValidPluginName } from '@/core/plugin';
import { z } from '@/core/zod';
import {
  areaNameSchema,
  channelNameSchema,
  channelRefSchema,
  layoutNameSchema,
  nameSchema,
  outputNameSchema,
  rendererNameSchema,
} from '@/schemas';

const ACCEPTED = [
  'a',
  '7',
  'menu',
  'restaurant-menu',
  'floor-2-east',
  '2026-12-27',
];

const REFUSED = [
  '',
  'Menu',
  'restaurantMenu',
  'restaurant_menu',
  'restaurant--menu',
  '-menu',
  'menu-',
  'restaurant menu',
  'menü',
  'a.b',
];

const accepts = (
  schema: z.ZodType,
  value: string,
): boolean => schema.safeParse(value).success;

describe(
  'a name that is a key',
  () => {
    it.each([
      [
        'channel',
        channelNameSchema,
      ],
      [
        'layout',
        layoutNameSchema,
      ],
      [
        'area',
        areaNameSchema,
      ],
      [
        'renderer',
        rendererNameSchema,
      ],
      [
        'one made with nameSchema',
        nameSchema('thing name'),
      ],
    ])(
      '%s: lower-case letters and digits, joined by single dashes',
      (
        _what,
        schema,
      ) => {
        expect(ACCEPTED.filter((value) => !accepts(
          schema,
          value,
        ))).toEqual([]);
        expect(REFUSED.filter((value) => accepts(
          schema,
          value,
        ))).toEqual([]);
      },
    );

    it(
      'holds for a plugin name',
      () => {
        expect(ACCEPTED.filter((value) => !isValidPluginName(value))).toEqual([]);
        expect(REFUSED.filter((value) => isValidPluginName(value))).toEqual([]);
      },
    );

    it(
      'says the rule in the message, beginning with what was named',
      () => {
        const result = nameSchema('script name').safeParse('Morning_Routine');
        expect(result.error?.issues[0]?.message).toBe('script name must be lower-case letters and digits, optionally joined by single dashes (`restaurant-menu`)');
      },
    );

    it(
      'is refused past its length',
      () => {
        expect(accepts(
          channelNameSchema,
          'a'.repeat(256),
        )).toBe(true);
        expect(accepts(
          channelNameSchema,
          'a'.repeat(257),
        )).toBe(false);
        expect(accepts(
          nameSchema(
            'cert name',
            64,
          ),
          'a'.repeat(65),
        )).toBe(false);
      },
    );

    it(
      'reaches a client as the pattern of the JSON Schema',
      () => {
        expect(z.toJSONSchema(channelNameSchema)).toMatchObject({
          type: 'string',
          pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
        });
      },
    );
  },
);

describe(
  'channelRefSchema',
  () => {
    it(
      'takes a name, or a plugin name and a name with a colon between them',
      () => {
        expect([
          'menu',
          'acme:menu',
          'acme-catalog:restaurant-menu',
        ].filter((value) => !accepts(
          channelRefSchema,
          value,
        ))).toEqual([]);
        expect([
          'Menu',
          'acme:Menu',
          'Acme:menu',
          'acme:restaurant_menu',
          'acme:menu-',
          'acme::menu',
          'a:b:c',
          ':menu',
          'acme:',
        ].filter((value) => accepts(
          channelRefSchema,
          value,
        ))).toEqual([]);
      },
    );
  },
);

describe(
  'outputNameSchema',
  () => {
    it(
      'takes a name, or flash: and a name',
      () => {
        expect([
          'main',
          'lobby-left',
          'flash:main',
          'flash:lobby-left',
        ].filter((value) => !accepts(
          outputNameSchema,
          value,
        ))).toEqual([]);
        expect([
          'Main',
          'lobby_left',
          'lobby:left',
          'flash:Main',
          'flash:flash:main',
          'flash:',
          'main-',
        ].filter((value) => accepts(
          outputNameSchema,
          value,
        ))).toEqual([]);
      },
    );
  },
);
