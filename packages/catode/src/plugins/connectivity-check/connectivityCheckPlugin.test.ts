import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Logger } from '@/core/logger';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import type { NotificationsState } from '@/plugins/notifications';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import { checkConnectivity } from './check';
import { connectivityCheckConfigSchema } from './configSchema';
import { connectivityCheckPlugin } from './connectivityCheckPlugin';
import { ping } from './ping';
import type {
  ConnectivityCheckConfig,
  ConnectivityCheckState,
  ConnectivityStatus,
} from './types';

vi.mock(
  './check',
  () => ({ checkConnectivity: vi.fn() }),
);
vi.mock(
  './ping',
  () => ({ ping: vi.fn() }),
);

const SECOND = 1_000;
const DAY = 24 * 60 * 60 * SECOND;

describe(
  'connectivity-check',
  () => {
    let harness: TestHarness;
    let manager: PluginManager;
    let ownLogger: Logger;
    const check = vi.mocked(checkConnectivity);

    const start = async (config: Record<string, unknown>): Promise<void> => {
      harness = await createTestHarness({
        prefix: 'catode-connectivity-check-',
        plugins: [connectivityCheckPlugin],
        configRaw: { 'connectivity-check': config },
      });
      const child = harness.logger.child.bind(harness.logger);
      harness.logger.child = ((bindings: Record<string, unknown>) => (
        bindings.plugin === 'connectivity-check' ? ownLogger : child(bindings)
      )) as Logger['child'];
      manager = new PluginManager(harness.managerContext);
      manager.register(layersPlugin);
      manager.register(notificationsPlugin);
      manager.register(connectivityCheckPlugin);
      await manager.startAll();
    };

    const status = (): ConnectivityStatus => harness.store.slice<ConnectivityCheckState>('connectivity-check').get().status;

    const notifications = (): NotificationsState => harness.store.slice<NotificationsState>('notifications').get();

    const nextCheck = async (result: Exclude<ConnectivityStatus, 'unknown'>): Promise<void> => {
      check.mockResolvedValueOnce(result);
      await vi.advanceTimersByTimeAsync(30 * SECOND);
    };

    beforeEach(() => {
      check.mockReset();
      ownLogger = fakeLogger();
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
          'Date',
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
          targets: ['192.0.2.1'],
        });
        expect(check).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(30 * SECOND - 1);
        expect(check).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(check).toHaveBeenCalledTimes(1);
        expect(check.mock.calls[0]![0]).toEqual(['192.0.2.1']);
        await vi.advanceTimersByTimeAsync(60 * SECOND);
        expect(check).toHaveBeenCalledTimes(3);
      },
    );

    it(
      'checks once per interval when the interval is 30 days',
      async () => {
        check.mockResolvedValue('online');
        await start({ every: '30d' });
        await vi.advanceTimersByTimeAsync(30 * DAY - 1);
        expect(check).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(check).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(30 * DAY);
        expect(check).toHaveBeenCalledTimes(2);
      },
    );

    it(
      'shows a warning while there is no internet and removes it when it is back',
      async () => {
        await start({ every: '30s' });

        await nextCheck('no-internet');
        expect(status()).toBe('no-internet');
        expect(notifications()).toEqual({
          'connectivity-check': {
            id: 'connectivity-check',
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
          'connectivity-check': {
            id: 'connectivity-check',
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
              id: 'connectivity-check',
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
          'connectivity-check:changed',
          ({ status: changed }) => {
            changes.push(changed);
          },
        );
        harness.bus.emit(
          'notifications:cancelled',
          { id: 'connectivity-check' },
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
        expect(check.mock.calls[0]![1].aborted).toBe(true);
        finish('no-network');
        await vi.advanceTimersByTimeAsync(0);
        expect(status()).toBe('unknown');
        expect(notifications()).toEqual({});
        expect(vi.getTimerCount()).toBe(0);
      },
    );

    it(
      'keeps the status while checks fail, logs the first failure after a success, and goes on',
      async () => {
        await start({ every: '30s' });
        await nextCheck('no-internet');
        check.mockRejectedValue(new Error('spawn ping ENOENT'));
        await vi.advanceTimersByTimeAsync(90 * SECOND);
        expect(check).toHaveBeenCalledTimes(4);
        expect(status()).toBe('no-internet');
        expect(ownLogger.error).toHaveBeenCalledTimes(1);

        check.mockReset();
        await nextCheck('online');
        expect(status()).toBe('online');

        check.mockRejectedValue(new Error('spawn ping ENOENT'));
        await vi.advanceTimersByTimeAsync(30 * SECOND);
        expect(ownLogger.error).toHaveBeenCalledTimes(2);
      },
    );
  },
);

describe(
  'connectivity-check config',
  () => {
    it(
      'has no interval and two targets by default',
      () => {
        expect(connectivityCheckConfigSchema.parse({})).toEqual({
          targets: [
            '1.1.1.1',
            '8.8.8.8',
          ],
        });
      },
    );

    it.each([
      '10',
      '500ms',
      'often',
    ])(
      'refuses the interval %s',
      (every) => {
        expect(connectivityCheckConfigSchema.safeParse({ every }).success).toBe(false);
      },
    );

    it(
      'accepts an interval longer than the longest timer of Node.js',
      () => {
        expect(connectivityCheckConfigSchema.safeParse({ every: '30d' }).success).toBe(true);
      },
    );

    it.each([
      '1.1.1.1',
      'gateway.example.com',
      '2606:4700:4700::1111',
      '::1',
    ])(
      'takes the target %s',
      (target) => {
        expect(connectivityCheckConfigSchema.safeParse({ targets: [target] }).success).toBe(true);
      },
    );

    it.each([
      '-f',
      '-c 100 1.1.1.1',
      '1.1.1.1:443',
      'https://1.1.1.1',
      ' 1.1.1.1',
      '',
    ])(
      'refuses the target "%s"',
      (target) => {
        expect(connectivityCheckConfigSchema.safeParse({ targets: [target] }).success).toBe(false);
      },
    );

    it(
      'refuses an empty list of targets',
      () => {
        expect(connectivityCheckConfigSchema.safeParse({ targets: [] }).success).toBe(false);
      },
    );
  },
);

describe(
  'connectivity-check doctor check',
  () => {
    const pinged = vi.mocked(ping);
    const run = (config: ConnectivityCheckConfig) => connectivityCheckPlugin.checks![0]!.run({
      config,
      dataDir: '/unused',
      deviceName: 'unused',
      logger: fakeLogger(),
    });
    const on = connectivityCheckConfigSchema.parse({ every: '30s' });

    beforeEach(() => {
      pinged.mockReset();
    });

    it(
      'passes without a ping when the plugin is off',
      async () => {
        expect(await run(connectivityCheckConfigSchema.parse({}))).toEqual({
          status: 'pass',
          message: 'connectivity-check is off',
        });
        expect(pinged).not.toHaveBeenCalled();
      },
    );

    it(
      'passes when the loopback address answers a ping',
      async () => {
        pinged.mockResolvedValue(true);
        expect(await run(on)).toMatchObject({ status: 'pass' });
        expect(pinged.mock.calls[0]![0]).toBe('127.0.0.1');
      },
    );

    it(
      'fails when the loopback address does not answer',
      async () => {
        pinged.mockResolvedValue(false);
        expect(await run(on)).toMatchObject({ status: 'fail' });
      },
    );

    it(
      'rejects, which doctor reports as a failure, when ping could not be started',
      async () => {
        pinged.mockRejectedValue(new Error('The ping program could not be started'));
        await expect(run(on)).rejects.toThrow('could not be started');
      },
    );
  },
);
