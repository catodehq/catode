import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import type { NotificationsState } from '@/plugins/notifications';
import { checkConnectivity } from './check';
import {
  connectivityConfigSchema,
  parseTarget,
} from './configSchema';
import { connectivityPlugin } from './connectivityPlugin';
import type {
  ConnectivityState,
  ConnectivityStatus,
} from './types';

vi.mock(
  './check',
  () => ({ checkConnectivity: vi.fn() }),
);

const SECOND = 1_000;

describe(
  'connectivity',
  () => {
    let harness: TestHarness;
    let manager: PluginManager;
    const check = vi.mocked(checkConnectivity);

    const start = async (config: Record<string, unknown>): Promise<void> => {
      harness = await createTestHarness({
        prefix: 'catode-connectivity-',
        plugins: [connectivityPlugin],
        configRaw: { connectivity: config },
      });
      harness.scheduler.registerCommands(harness.commands);
      manager = new PluginManager(harness.managerContext);
      manager.register(layersPlugin);
      manager.register(notificationsPlugin);
      manager.register(connectivityPlugin);
      await manager.startAll();
    };

    const status = (): ConnectivityStatus => harness.store.slice<ConnectivityState>('connectivity').get().status;

    const notifications = (): NotificationsState => harness.store.slice<NotificationsState>('notifications').get();

    const nextCheck = async (result: Exclude<ConnectivityStatus, 'unknown'>): Promise<void> => {
      check.mockResolvedValueOnce(result);
      await vi.advanceTimersByTimeAsync(30 * SECOND);
    };

    beforeEach(() => {
      check.mockReset();
      vi.useFakeTimers({
        toFake: [
          'setInterval',
          'clearInterval',
        ],
      });
    });

    afterEach(async () => {
      await manager.stopAll();
      vi.useRealTimers();
      await harness.cleanup();
    });

    it(
      'checks nothing when no interval is configured',
      async () => {
        await start({});
        expect(vi.getTimerCount()).toBe(0);
        expect(status()).toBe('unknown');
      },
    );

    it(
      'checks once per interval and not at the start, with the configured targets',
      async () => {
        check.mockResolvedValue('online');
        await start({
          every: '30s',
          targets: ['192.0.2.1:8443'],
        });
        expect(check).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(30 * SECOND - 1);
        expect(check).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(check).toHaveBeenCalledTimes(1);
        expect(check.mock.calls[0]![0]).toEqual([
          {
            host: '192.0.2.1',
            port: 8443,
          },
        ]);
        await vi.advanceTimersByTimeAsync(60 * SECOND);
        expect(check).toHaveBeenCalledTimes(3);
      },
    );

    it(
      'shows a warning while there is no internet and removes it when it is back',
      async () => {
        await start({ every: '30s' });

        await nextCheck('no-internet');
        expect(status()).toBe('no-internet');
        expect(notifications()).toEqual({
          connectivity: {
            id: 'connectivity',
            title: 'No internet connection',
            severity: 'warning',
          },
        });

        await nextCheck('online');
        expect(status()).toBe('online');
        expect(notifications()).toEqual({});
      },
    );

    it(
      'shows an error while there is no network, in place of the warning',
      async () => {
        await start({ every: '30s' });
        await nextCheck('no-internet');

        await nextCheck('no-network');
        expect(notifications()).toEqual({
          connectivity: {
            id: 'connectivity',
            title: 'No network connection',
            severity: 'error',
          },
        });
      },
    );

    it(
      'removes a notice left from before a restart at the first check that is online',
      async () => {
        await start({ every: '30s' });
        harness.bus.emit(
          'notifications:shown',
          {
            notification: {
              id: 'connectivity',
              title: 'No internet connection',
              severity: 'warning',
            },
          },
        );

        await nextCheck('online');
        expect(notifications()).toEqual({});
      },
    );

    it(
      'does not show a dismissed notice again while the result stays the same',
      async () => {
        await start({ every: '30s' });
        await nextCheck('no-internet');
        const changes: ConnectivityStatus[] = [];
        harness.bus.on(
          'connectivity:changed',
          ({ status: changed }) => {
            changes.push(changed);
          },
        );
        harness.bus.emit(
          'notifications:cancelled',
          { id: 'connectivity' },
        );

        await nextCheck('no-internet');
        expect(changes).toEqual([]);
        expect(notifications()).toEqual({});
      },
    );

    it(
      'skips a check while the one before it has not finished',
      async () => {
        await start({ every: '30s' });
        let finish: (result: 'online') => void = () => undefined;
        check.mockReturnValueOnce(new Promise((resolve) => {
          finish = resolve;
        }));

        await vi.advanceTimersByTimeAsync(90 * SECOND);
        expect(check).toHaveBeenCalledTimes(1);

        finish('online');
        await nextCheck('online');
        expect(check).toHaveBeenCalledTimes(2);
      },
    );

    it(
      'does nothing with the result of a check that ends after the stop',
      async () => {
        await start({ every: '30s' });
        let finish: (result: 'no-network') => void = () => undefined;
        check.mockReturnValueOnce(new Promise((resolve) => {
          finish = resolve;
        }));
        await vi.advanceTimersByTimeAsync(30 * SECOND);

        await manager.stopAll();
        expect(check.mock.calls[0]![2].aborted).toBe(true);
        finish('no-network');
        await vi.advanceTimersByTimeAsync(0);
        expect(status()).toBe('unknown');
        expect(notifications()).toEqual({});
        expect(vi.getTimerCount()).toBe(0);
      },
    );

    it(
      'logs a check that throws and goes on',
      async () => {
        await start({ every: '30s' });
        check.mockRejectedValueOnce(new Error('boom'));
        await vi.advanceTimersByTimeAsync(30 * SECOND);

        await nextCheck('no-internet');
        expect(status()).toBe('no-internet');
      },
    );
  },
);

describe(
  'connectivity config',
  () => {
    it(
      'has no interval and two targets by default',
      () => {
        expect(connectivityConfigSchema.parse({})).toEqual({
          targets: [
            '1.1.1.1:443',
            '8.8.8.8:443',
          ],
        });
      },
    );

    it.each([
      '10',
      '500ms',
      '30d',
      'often',
    ])(
      'refuses the interval %s',
      (every) => {
        expect(connectivityConfigSchema.safeParse({ every }).success).toBe(false);
      },
    );

    it.each([
      [
        '1.1.1.1:443',
        {
          host: '1.1.1.1',
          port: 443,
        },
      ],
      [
        'gateway.example.com:80',
        {
          host: 'gateway.example.com',
          port: 80,
        },
      ],
      [
        '[2606:4700:4700::1111]:443',
        {
          host: '2606:4700:4700::1111',
          port: 443,
        },
      ],
    ])(
      'reads the target %s',
      (
        text,
        target,
      ) => {
        expect(parseTarget(text)).toEqual(target);
      },
    );

    it.each([
      '1.1.1.1',
      '1.1.1.1:0',
      '1.1.1.1:65536',
      '2606:4700:4700::1111:443',
      'https://1.1.1.1:443',
      ' 1.1.1.1:443',
      ':443',
    ])(
      'refuses the target %s',
      (text) => {
        expect(connectivityConfigSchema.safeParse({ targets: [text] }).success).toBe(false);
      },
    );

    it(
      'refuses an empty list of targets',
      () => {
        expect(connectivityConfigSchema.safeParse({ targets: [] }).success).toBe(false);
      },
    );
  },
);
