import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  beyondTabs,
  inSidebarOrder,
  tabsOf,
} from '@/lib/navOrder';

const at = (...addresses: string[]) => addresses.map((href) => ({ href }));
const addresses = (items: { href: string }[]) => items.map((item) => item.href);

describe(
  'navigation order',
  () => {
    const given = at(
      '/',
      '/outputs',
      '/layouts',
      '/scripts',
      '/managed-channels',
      '/cron',
      '/rooms',
    );

    it(
      'puts the channels page between the dashboard and the outputs',
      () => {
        expect(addresses(inSidebarOrder(given))).toEqual([
          '/',
          '/managed-channels',
          '/outputs',
          '/layouts',
          '/scripts',
          '/cron',
          '/rooms',
        ]);
      },
    );

    it(
      'keeps pages it does not place in the order they were given',
      () => {
        expect(addresses(inSidebarOrder(at(
          '/rooms',
          '/cron',
          '/',
        )))).toEqual([
          '/',
          '/rooms',
          '/cron',
        ]);
      },
    );

    it(
      'shows the channels page as a tab on a narrow screen',
      () => {
        expect(addresses(tabsOf(given))).toEqual([
          '/',
          '/outputs',
          '/layouts',
          '/managed-channels',
        ]);
        expect(addresses(beyondTabs(given))).toEqual([
          '/scripts',
          '/cron',
          '/rooms',
        ]);
      },
    );

    it(
      'has no channels tab while the gateway lists no such page',
      () => {
        expect(addresses(tabsOf(at(
          '/',
          '/outputs',
        )))).toEqual([
          '/',
          '/outputs',
        ]);
      },
    );
  },
);
