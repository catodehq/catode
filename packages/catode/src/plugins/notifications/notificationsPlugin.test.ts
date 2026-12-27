import Fastify from 'fastify';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cmd } from '@/core/command';
import type { HttpServer } from '@/core/http';
import { PluginManager } from '@/core/plugin';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as layersPlugin } from '@/plugins/layers';
import type { LayersState } from '@/plugins/layers';
import { notificationsPlugin } from './notificationsPlugin';
import type { NotificationsState } from './types';

const setup = async (options?: { dataDir?: string }): Promise<{
  harness: TestHarness;
  manager: PluginManager;
}> => {
  const harness = options?.dataDir === undefined
    ? await createTestHarness({ prefix: 'catode-notifications-' })
    : await createTestHarness({
        prefix: 'catode-notifications-',
        dataDir: options.dataDir,
      });
  harness.scheduler.registerCommands(harness.commands);
  const manager = new PluginManager(harness.managerContext);
  manager.register(layersPlugin);
  manager.register(notificationsPlugin);
  await manager.startAll();
  return {
    harness,
    manager,
  };
};

const getNotifications = (harness: TestHarness): NotificationsState =>
  harness.store.slice<NotificationsState>('notifications').get();

const AUTO_CANCEL_PREFIX = 'notifications:auto-cancel:';

const BASE_TIME = 1_700_000_040_000;

describe(
  'NotificationsPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      vi.useRealTimers();
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    it(
      'serves the page its layers show, with the script the page loads',
      async () => {
        const { harness } = await setup();
        dataDir = harness.dataDir;
        const routes = harness.pluginContextFor('notifications').content.mounts().get('notifications');
        const app = Fastify();
        await app.register(
          async (scope) => routes?.(scope as unknown as HttpServer),
          { prefix: '/content/notifications' },
        );

        const page = await app.inject({
          method: 'GET',
          url: '/content/notifications/index.html',
        });
        expect(page.statusCode).toBe(200);
        expect(page.headers['content-type']).toMatch(/text\/html/);
        const script = /<script[^>]+src="\.\/([^"]+)"/.exec(page.body)?.[1];
        expect(script).toBeDefined();
        const loaded = await app.inject({
          method: 'GET',
          url: `/content/notifications/${script}`,
        });
        expect(loaded.statusCode).toBe(200);
        expect(loaded.headers['content-type']).toMatch(/javascript/);
        await app.close();
      },
    );

    describe(
      'layers on a display',
      () => {
        const getLayers = (harness: TestHarness) =>
          harness.store.slice<LayersState>('layers').get();

        it(
          'provides no layer while there is no notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            expect(getLayers(harness)).toEqual({});
          },
        );

        it(
          'provides a stack above the layouts and one above a lock screen while there is a notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute(cmd(
              'notifications:show',
              {
                id: 'hello',
                title: 'Hi',
              },
            ));

            expect(getLayers(harness)).toMatchObject({
              'notifications:toasts': {
                level: 'normal',
                interactive: false,
                page: 'content/notifications/index.html',
                slices: [
                  'notifications',
                  'lock',
                ],
                env: { emergency: false },
              },
              'notifications:emergency': {
                level: 'alert',
                interactive: false,
                page: 'content/notifications/index.html',
                slices: [
                  'notifications',
                  'lock',
                ],
                env: { emergency: true },
              },
            });
          },
        );

        it(
          'keeps the same layers while further notifications come and go',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute(cmd(
              'notifications:show',
              { id: 'first' },
            ));
            const layers = getLayers(harness);

            await harness.commands.execute(cmd(
              'notifications:show',
              { id: 'second' },
            ));
            await harness.commands.execute(cmd(
              'notifications:cancel',
              { id: 'first' },
            ));

            expect(getLayers(harness)).toBe(layers);
          },
        );

        it(
          'removes both layers with the last notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute(cmd(
              'notifications:show',
              { id: 'only' },
            ));

            await harness.commands.execute(cmd(
              'notifications:cancel',
              { id: 'only' },
            ));

            expect(getLayers(harness)).toEqual({});
          },
        );
      },
    );

    describe(
      'notifications:show',
      () => {
        it(
          'adds a notification to the slice with default severity info',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'hello',
                title: 'Hi',
              },
            });

            const state = getNotifications(harness);
            expect(state.hello).toBeDefined();
            expect(state.hello?.title).toBe('Hi');
            expect(state.hello?.severity).toBe('info');
          },
        );

        it(
          'returns the id the caller passed',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const result = await harness.commands.execute(cmd(
              'notifications:show',
              {
                id: 'hello',
                title: 'Hi',
              },
            ));

            expect(result).toEqual({ id: 'hello' });
          },
        );

        it(
          'returns the id it made up, and that id cancels the notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const { id } = await harness.commands.execute(cmd(
              'notifications:show',
              {
                title: 'Hi',
                duration: '1m',
              },
            ));

            expect(Object.keys(getNotifications(harness))).toEqual([id]);
            await harness.commands.execute(cmd(
              'notifications:cancel',
              { id },
            ));
            expect(getNotifications(harness)).toEqual({});
          },
        );

        it(
          'preserves the configured severity, body, image, fullscreen, emergency',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'fire',
                title: 'Fire!',
                body: 'evacuate',
                severity: 'error',
                image: 'https://example.com/fire.png',
                fullscreen: true,
                emergency: true,
              },
            });

            const notification = getNotifications(harness).fire;
            expect(notification).toEqual({
              id: 'fire',
              title: 'Fire!',
              body: 'evacuate',
              severity: 'error',
              image: 'https://example.com/fire.png',
              fullscreen: true,
              emergency: true,
            });
          },
        );

        it(
          'emits notifications:shown with the materialized notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const observed = vi.fn();
            harness.bus.on(
              'notifications:shown',
              observed,
            );

            await harness.commands.execute({
              'notifications:show': {
                id: 'hello',
                title: 'Hi',
              },
            });

            expect(observed).toHaveBeenCalledOnce();
            expect(observed).toHaveBeenCalledWith({
              notification: {
                id: 'hello',
                title: 'Hi',
                severity: 'info',
              },
            });
          },
        );

        it(
          'replaces an existing notification with the same id',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                title: 'first',
                severity: 'warning',
              },
            });
            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                title: 'second',
                severity: 'success',
              },
            });

            const notification = getNotifications(harness).job;
            expect(notification?.title).toBe('second');
            expect(notification?.severity).toBe('success');
          },
        );

        it(
          'no delay means no scheduler entry — sticky notification',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'sticky',
                title: 'sticks around',
              },
            });

            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}sticky`)).toBe(false);
          },
        );

        it(
          'with `duration` schedules an auto-cancel that fires after the delay',
          async () => {
            vi.useFakeTimers();
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'toast',
                title: 'will fade',
                duration: '5s',
              },
            });
            expect(getNotifications(harness).toast).toBeDefined();
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}toast`)).toBe(true);

            await vi.advanceTimersByTimeAsync(5_000);

            expect(getNotifications(harness).toast).toBeUndefined();
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}toast`)).toBe(false);
          },
        );

        it(
          'with `until` schedules an auto-cancel at the wall-clock time',
          async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(
              2026,
              4,
              20,
              14,
              0,
              0,
              0,
            ));
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'meeting',
                title: 'standup soon',
                until: '16:00',
              },
            });
            expect(getNotifications(harness).meeting).toBeDefined();

            await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);

            expect(getNotifications(harness).meeting).toBeUndefined();
          },
        );

        it(
          're-showing the same id with a new duration replaces the prior timer',
          async () => {
            vi.useFakeTimers();
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                duration: '1h',
              },
            });
            await vi.advanceTimersByTimeAsync(30 * 60 * 1000);

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                duration: '10s',
              },
            });

            await vi.advanceTimersByTimeAsync(10_000);
            expect(getNotifications(harness).job).toBeUndefined();
          },
        );

        it(
          're-showing the same id without a delay cancels the prior timer (now sticky)',
          async () => {
            vi.useFakeTimers();
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                duration: '1h',
              },
            });
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}job`)).toBe(true);

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                title: 'now sticky',
              },
            });
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}job`)).toBe(false);

            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
            expect(getNotifications(harness).job).toBeDefined();
          },
        );

        it(
          'a rejected re-show leaves the prior timer in place',
          async () => {
            vi.useFakeTimers();
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'job',
                duration: '1h',
              },
            });

            await expect(harness.commands.execute({
              'notifications:show': {
                id: 'job',
                until: 'not a time',
              },
            })).rejects.toThrow();

            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}job`)).toBe(true);
            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
            expect(getNotifications(harness).job).toBeUndefined();
          },
        );

        it(
          'generates an internal id when none is provided and a delay is set',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                body: 'self-clearing',
                duration: '30s',
              },
            });

            const ids = Object.keys(getNotifications(harness));
            expect(ids).toHaveLength(1);
            const id = ids[0]!;
            expect(id.length).toBeGreaterThan(0);
            expect(getNotifications(harness)[id]?.body).toBe('self-clearing');
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}${id}`)).toBe(true);
          },
        );

        it(
          'two id-less shows produce two distinct notifications',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                body: 'first',
                duration: '30s',
              },
            });
            await harness.commands.execute({
              'notifications:show': {
                body: 'second',
                duration: '30s',
              },
            });

            const ids = Object.keys(getNotifications(harness));
            expect(ids).toHaveLength(2);
          },
        );

        it(
          'rejects a sticky notification without an id',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({
              'notifications:show': {
                body: 'no id, no delay',
              },
            })).rejects.toThrow();
          },
        );

        it(
          'rejects payloads with both duration and until',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({
              'notifications:show': {
                id: 'bad',
                duration: '5s',
                until: '16:00',
              },
            })).rejects.toThrow();
          },
        );
      },
    );

    describe(
      'notifications:cancel',
      () => {
        it(
          'removes the notification from the slice',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'gone',
                title: 'bye',
              },
            });
            await harness.commands.execute({
              'notifications:cancel': { id: 'gone' },
            });

            expect(getNotifications(harness).gone).toBeUndefined();
          },
        );

        it(
          'emits notifications:cancelled with the id',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'bye',
              },
            });

            const observed = vi.fn();
            harness.bus.on(
              'notifications:cancelled',
              observed,
            );

            await harness.commands.execute({
              'notifications:cancel': { id: 'bye' },
            });

            expect(observed).toHaveBeenCalledOnce();
            expect(observed).toHaveBeenCalledWith({ id: 'bye' });
          },
        );

        it(
          'cancels the pending auto-cancel timer',
          async () => {
            vi.useFakeTimers();
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'notifications:show': {
                id: 'toast',
                duration: '1h',
              },
            });
            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}toast`)).toBe(true);

            await harness.commands.execute({
              'notifications:cancel': { id: 'toast' },
            });

            expect(harness.scheduler.has(`${AUTO_CANCEL_PREFIX}toast`)).toBe(false);
          },
        );

        it(
          'is a no-op for an unknown id',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const observed = vi.fn();
            harness.bus.on(
              'notifications:cancelled',
              observed,
            );

            await harness.commands.execute({
              'notifications:cancel': { id: 'never-existed' },
            });

            expect(observed).not.toHaveBeenCalled();
          },
        );
      },
    );

    describe(
      'persistence and rehydrate',
      () => {
        const restart = async (firstDataDir: string): Promise<TestHarness> => {
          const harness = await createTestHarness({
            prefix: 'catode-notifications-',
            dataDir: firstDataDir,
          });
          harness.scheduler.registerCommands(harness.commands);
          const manager = new PluginManager(harness.managerContext);
          manager.register(layersPlugin);
          manager.register(notificationsPlugin);
          await manager.setupAll();
          await harness.store.rehydrate();
          harness.scheduler.rehydrate();
          await manager.startAll();
          return harness;
        };

        it(
          'provides the layers at start for a notification stored before a restart',
          async () => {
            const first = await setup();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute(cmd(
              'notifications:show',
              { id: 'sticky' },
            ));
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);

            expect(Object.keys(second.store.slice<LayersState>('layers').get())).toEqual([
              'notifications:toasts',
              'notifications:emergency',
            ]);
          },
        );

        it(
          'sticky notifications survive a restart',
          async () => {
            const first = await setup();
            dataDir = first.harness.dataDir;

            await first.harness.commands.execute({
              'notifications:show': {
                id: 'sticky',
                title: 'persistent',
                severity: 'warning',
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            const state = second.store.slice<NotificationsState>('notifications').get();
            expect(state.sticky).toEqual({
              id: 'sticky',
              title: 'persistent',
              severity: 'warning',
            });
          },
        );

        it(
          'catchup persistence clears expired notifications on rehydrate',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.harness.dataDir;

            await first.harness.commands.execute({
              'notifications:show': {
                id: 'stale',
                duration: '5s',
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            vi.setSystemTime(BASE_TIME + 3_600_000);
            const second = await restart(first.harness.dataDir);

            await vi.advanceTimersByTimeAsync(0);
            expect(second.store.slice<NotificationsState>('notifications').get().stale).toBeUndefined();
          },
        );
      },
    );
  },
);
