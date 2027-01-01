import { createServer } from 'node:net';
import type {
  AddressInfo,
  Server,
} from 'node:net';
import { Aedes } from 'aedes';
import type { AedesPublishPacket } from 'aedes';
import { connect } from 'mqtt';
import type { MqttClient } from 'mqtt';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type { CounterState } from '@/test-fixtures/counterPlugin';
import { mqttConfigSchema } from './configSchema';
import { startMqttClient } from './runtime';
import type { MqttRuntime } from './runtime';
import {
  commandResultTopic,
  commandTopic,
  rootTopic,
  sharedCommandTopic,
  stateTopic,
  statusTopic,
} from './topics';
import type { MqttConfig } from './types';

describe(
  'MqttPlugin (integration, embedded broker)',
  () => {
    let broker: Aedes;
    let server: Server;
    let brokerUrl: string;
    let harness: TestHarness | undefined;
    let runtime: MqttRuntime | undefined;
    const clients: MqttClient[] = [];
    const gateways: {
      harness: TestHarness;
      runtime: MqttRuntime;
    }[] = [];

    beforeAll(async () => {
      // `new Aedes()` isn't ready synchronously; QoS-1 publishes never ack.
      broker = await Aedes.createBroker();
      server = createServer((socket) => {
        broker.handle(socket);
      });
      await new Promise<void>((resolve) => {
        server.listen(
          0,
          '127.0.0.1',
          resolve,
        );
      });
      brokerUrl = `mqtt://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      await new Promise<void>((resolve) => {
        broker.close(() => resolve());
      });
    });

    afterEach(async () => {
      if (runtime) {
        await runtime.stop();
        runtime = undefined;
      }
      for (const client of clients.splice(0)) {
        await client.endAsync(true);
      }
      if (harness) {
        await harness.cleanup();
        harness = undefined;
      }
      for (const gateway of gateways.splice(0)) {
        await gateway.runtime.stop();
        await gateway.harness.cleanup();
      }
    });

    async function setup(): Promise<TestHarness> {
      const built = await createTestHarness({ prefix: 'catode-mqtt-int-' });
      await counterPlugin.onRegister?.(built.pluginContextFor('counter'));
      harness = built;
      return built;
    }

    function config(overrides: Record<string, unknown> = {}): MqttConfig {
      return mqttConfigSchema.parse({
        enabled: true,
        broker: brokerUrl,
        state: ['counter'],
        ...overrides,
      });
    }

    async function startGateway(
      deviceName: string,
      labels: string[],
    ): Promise<TestHarness> {
      const built = await createTestHarness({ prefix: 'catode-mqtt-int-' });
      await counterPlugin.onRegister?.(built.pluginContextFor('counter'));
      const subscribed = waitForSubscribe(
        broker,
        sharedCommandTopic('site'),
      );
      gateways.push({
        harness: built,
        runtime: startMqttClient({
          config: config({ baseTopic: 'site' }),
          deviceName,
          labels,
          store: built.store,
          commands: built.commands,
          bus: built.bus,
          logger: built.logger,
          authn: built.authn,
          authz: built.authz,
        }),
      });
      await subscribed;
      return built;
    }

    async function connectClient(): Promise<MqttClient> {
      const client = connect(brokerUrl);
      clients.push(client);
      await new Promise<void>((resolve) => {
        client.once(
          'connect',
          () => resolve(),
        );
      });
      return client;
    }

    it(
      'publishes a retained online status on connect',
      async () => {
        const h = await setup();
        const root = rootTopic(
          'catode',
          'dev-online',
        );
        const watch = watchBroker(broker);
        runtime = startMqttClient({
          config: config(),
          deviceName: 'dev-online',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        });

        const online = await watch.waitForPublish(statusTopic(root));
        expect(online.payload).toBe('online');
        expect(online.retain).toBe(true);
        watch.stop();
      },
      15000,
    );

    it(
      'round-trips: retained initial state, inbound command execution, state republish',
      async () => {
        const h = await setup();
        const root = rootTopic(
          'catode',
          'dev-rt',
        );
        const watch = watchBroker(broker);
        runtime = startMqttClient({
          config: config(),
          deviceName: 'dev-rt',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        });
        await watch.waitForPublish(statusTopic(root));
        await waitForSubscribe(
          broker,
          commandTopic(root),
        );
        watch.stop();

        const subscriber = await connectClient();
        const inbox = watchClient(subscriber);
        await subscriber.subscribeAsync(
          stateTopic(
            root,
            'counter',
          ),
          { qos: 1 },
        );
        const initial = await inbox.waitFor(stateTopic(
          root,
          'counter',
        ));
        expect((JSON.parse(initial.payload) as CounterState).count).toBe(0);

        const publisher = await connectClient();
        await publisher.publishAsync(
          commandTopic(root),
          JSON.stringify({ 'counter:increment': { by: 5 } }),
          { qos: 1 },
        );

        const updated = await inbox.waitFor(stateTopic(
          root,
          'counter',
        ));
        expect((JSON.parse(updated.payload) as CounterState).count).toBe(5);
        expect(h.store.slice<CounterState>('counter').get().count).toBe(5);
      },
      15000,
    );

    it(
      'denies a command outside the allowlist and reports it on command/result',
      async () => {
        const h = await setup();
        const root = rootTopic(
          'catode',
          'dev-deny',
        );
        const watch = watchBroker(broker);
        runtime = startMqttClient({
          config: config({
            command: {
              enabled: true,
              allow: ['noop:allowed'],
            },
          }),
          deviceName: 'dev-deny',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        });
        await watch.waitForPublish(statusTopic(root));
        await waitForSubscribe(
          broker,
          commandTopic(root),
        );
        watch.stop();

        const subscriber = await connectClient();
        const inbox = watchClient(subscriber);
        await subscriber.subscribeAsync(
          commandResultTopic(root),
          { qos: 1 },
        );

        const publisher = await connectClient();
        await publisher.publishAsync(
          commandTopic(root),
          JSON.stringify({ 'counter:increment': { by: 1 } }),
          { qos: 1 },
        );

        const result = await inbox.waitFor(commandResultTopic(root));
        const parsed = JSON.parse(result.payload) as {
          ok: boolean;
          command: string;
        };
        expect(parsed.ok).toBe(false);
        expect(parsed.command).toBe('counter:increment');
        expect(h.store.slice<CounterState>('counter').get().count).toBe(0);
      },
      15000,
    );

    it(
      'denies an under-privileged command (auth on, role viewer) and reports it',
      async () => {
        const h = await setup();
        h.authn.register(() => ({ kind: 'disabled' }));
        const root = rootTopic(
          'catode',
          'dev-role',
        );
        const watch = watchBroker(broker);
        runtime = startMqttClient({
          config: config({ command: { role: 'viewer' } }),
          deviceName: 'dev-role',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        });
        await watch.waitForPublish(statusTopic(root));
        await waitForSubscribe(
          broker,
          commandTopic(root),
        );
        watch.stop();

        const subscriber = await connectClient();
        const inbox = watchClient(subscriber);
        await subscriber.subscribeAsync(
          commandResultTopic(root),
          { qos: 1 },
        );

        const publisher = await connectClient();
        await publisher.publishAsync(
          commandTopic(root),
          JSON.stringify({ 'counter:increment': { by: 1 } }),
          { qos: 1 },
        );

        const result = await inbox.waitFor(commandResultTopic(root));
        const parsed = JSON.parse(result.payload) as {
          ok: boolean;
          command: string;
          error: string;
        };
        expect(parsed.ok).toBe(false);
        expect(parsed.command).toBe('counter:increment');
        expect(parsed.error).toContain('denied');
        expect(h.store.slice<CounterState>('counter').get().count).toBe(0);
      },
      15000,
    );

    it(
      'runs a command from the topic of all gateways on the gateways it selects, and on no other',
      async () => {
        const counterOf = (gateway: TestHarness): number => gateway.store.slice<CounterState>('counter').get().count;
        const counterTopic = (deviceName: string): string => stateTopic(
          rootTopic(
            'site',
            deviceName,
          ),
          'counter',
        );
        const lobbyOne = await startGateway(
          'lobby-1',
          [
            'lobby',
            'floor-1',
          ],
        );
        const lobbyTwo = await startGateway(
          'lobby-2',
          [
            'lobby',
            'floor-2',
          ],
        );
        const kitchen = await startGateway(
          'kitchen',
          [
            'kitchen',
            'floor-2',
          ],
        );
        const names = [
          'lobby-1',
          'lobby-2',
          'kitchen',
        ];

        const subscriber = await connectClient();
        const inbox = watchClient(subscriber);
        await subscriber.subscribeAsync(
          [
            'site/+/state/counter',
            'site/+/command/result',
          ],
          { qos: 1 },
        );
        await Promise.all(names.map((name) => inbox.waitFor(counterTopic(name))));

        const publisher = await connectClient();
        const send = (
          select: unknown,
          command: Record<string, unknown>,
        ): Promise<unknown> => publisher.publishAsync(
          sharedCommandTopic('site'),
          JSON.stringify({
            select,
            command,
          }),
          { qos: 1 },
        );

        await send(
          { labels: 'lobby' },
          { 'counter:increment': { by: 1 } },
        );
        await inbox.waitFor(counterTopic('lobby-1'));
        await inbox.waitFor(counterTopic('lobby-2'));

        await send(
          {
            labels: {
              $all: [
                'floor-2',
                'lobby',
              ],
            },
          },
          { 'counter:increment': { by: 10 } },
        );
        await inbox.waitFor(counterTopic('lobby-2'));

        await send(
          {
            name: {
              $in: [
                'lobby-1',
                'kitchen',
              ],
            },
          },
          { 'counter:increment': { by: 1000 } },
        );
        await inbox.waitFor(counterTopic('lobby-1'));
        await inbox.waitFor(counterTopic('kitchen'));

        await send(
          'all',
          { 'counter:increment': { by: 100 } },
        );
        await Promise.all(names.map((name) => inbox.waitFor(counterTopic(name))));

        expect(counterOf(lobbyOne)).toBe(1101);
        expect(counterOf(lobbyTwo)).toBe(111);
        expect(counterOf(kitchen)).toBe(1100);

        await send(
          { name: 'kitchen' },
          { 'nope:nothing': {} },
        );
        const failure = await inbox.waitFor(commandResultTopic(rootTopic(
          'site',
          'kitchen',
        )));
        expect(JSON.parse(failure.payload)).toMatchObject({
          ok: false,
          command: 'nope:nothing',
        });
        await expect(inbox.waitFor(
          commandResultTopic(rootTopic(
            'site',
            'lobby-1',
          )),
          300,
        )).rejects.toThrow('timeout');
      },
      15000,
    );

    it(
      'publishes a retained offline status on graceful stop',
      async () => {
        const h = await setup();
        const root = rootTopic(
          'catode',
          'dev-offline',
        );
        const watch = watchBroker(broker);
        runtime = startMqttClient({
          config: config(),
          deviceName: 'dev-offline',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        });
        const online = await watch.waitForPublish(statusTopic(root));
        expect(online.payload).toBe('online');

        await runtime.stop();
        runtime = undefined;

        const offline = await watch.waitForPublish(statusTopic(root));
        expect(offline.payload).toBe('offline');
        expect(offline.retain).toBe(true);
        watch.stop();
      },
      15000,
    );
  },
);

type PublishRecord = {
  topic: string;
  payload: string;
  retain: boolean;
};

function watchBroker(broker: Aedes): {
  waitForPublish: (topic: string, timeout?: number) => Promise<PublishRecord>;
  stop: () => void;
} {
  const seen: PublishRecord[] = [];
  const waiters: { topic: string;
    resolve: (record: PublishRecord) => void; }[] = [];
  const onPublish = (packet: AedesPublishPacket): void => {
    const record: PublishRecord = {
      topic: packet.topic,
      payload: packet.payload.toString(),
      retain: packet.retain === true,
    };
    const index = waiters.findIndex((waiter) => waiter.topic === record.topic);
    if (index >= 0) {
      waiters.splice(
        index,
        1,
      )[0]!.resolve(record);
    } else {
      seen.push(record);
    }
  };
  broker.on(
    'publish',
    onPublish,
  );
  return {
    waitForPublish: (
      topic,
      timeout = 5000,
    ) => take(
      seen,
      waiters,
      topic,
      timeout,
      `broker publish ${topic}`,
    ),
    stop: () => broker.removeListener(
      'publish',
      onPublish,
    ),
  };
}

function watchClient(client: MqttClient): {
  waitFor: (topic: string, timeout?: number) => Promise<PublishRecord>;
} {
  const seen: PublishRecord[] = [];
  const waiters: { topic: string;
    resolve: (record: PublishRecord) => void; }[] = [];
  client.on(
    'message',
    (
      topic: string,
      payload: Buffer,
    ) => {
      const record: PublishRecord = {
        topic,
        payload: payload.toString(),
        retain: false,
      };
      const index = waiters.findIndex((waiter) => waiter.topic === topic);
      if (index >= 0) {
        waiters.splice(
          index,
          1,
        )[0]!.resolve(record);
      } else {
        seen.push(record);
      }
    },
  );
  return {
    waitFor: (
      topic,
      timeout = 5000,
    ) => take(
      seen,
      waiters,
      topic,
      timeout,
      `client message ${topic}`,
    ),
  };
}

function take(
  seen: PublishRecord[],
  waiters: { topic: string;
    resolve: (record: PublishRecord) => void; }[],
  topic: string,
  timeout: number,
  label: string,
): Promise<PublishRecord> {
  const index = seen.findIndex((record) => record.topic === topic);
  if (index >= 0) {
    return Promise.resolve(seen.splice(
      index,
      1,
    )[0]!);
  }
  return new Promise((
    resolve,
    reject,
  ) => {
    const timer = setTimeout(
      () => reject(new Error(`timeout waiting for ${label}`)),
      timeout,
    );
    waiters.push({
      topic,
      resolve: (record) => {
        clearTimeout(timer);
        resolve(record);
      },
    });
  });
}

function waitForSubscribe(
  broker: Aedes,
  topic: string,
  timeout = 5000,
): Promise<void> {
  return new Promise((
    resolve,
    reject,
  ) => {
    const onSubscribe = (subscriptions: { topic: string }[]): void => {
      if (subscriptions.some((subscription) => subscription.topic === topic)) {
        clearTimeout(timer);
        broker.removeListener(
          'subscribe',
          onSubscribe,
        );
        resolve();
      }
    };
    const timer = setTimeout(
      () => {
        broker.removeListener(
          'subscribe',
          onSubscribe,
        );
        reject(new Error(`timeout waiting for subscribe ${topic}`));
      },
      timeout,
    );
    broker.on(
      'subscribe',
      onSubscribe,
    );
  });
}
