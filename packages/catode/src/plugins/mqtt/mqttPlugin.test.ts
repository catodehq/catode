import {
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Authenticator } from '@/core/authn';
import { Authorizer } from '@/core/authz';
import type { Logger } from '@/core/logger';
import type { TestHarness } from '@/core/testing';
import { createTestHarness } from '@/core/testing';
import { isAppError } from '@/lib/errors';
import { mqttConfigSchema } from './configSchema';
import { mqttPlugin } from './mqttPlugin';
import {
  commandAuthorizer,
  handleCommandMessage,
  handleSharedCommandMessage,
  startMqttClient,
} from './runtime';
import type { CommandDispatch } from './runtime';
import {
  commandResultTopic,
  commandTopic,
  rootTopic,
  sanitizeTopicLevel,
  sharedCommandTopic,
  stateTopic,
  statusTopic,
} from './topics';
import type {
  MqttConfig,
  MqttState,
} from './types';

const silentLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as unknown as Logger;

function dispatchStub(overrides: Partial<CommandDispatch> = {}): {
  dispatch: CommandDispatch;
  execute: ReturnType<typeof vi.fn>;
  onResult: ReturnType<typeof vi.fn>;
} {
  const execute = vi.fn(async () => undefined);
  const onResult = vi.fn();
  const dispatch: CommandDispatch = {
    execute,
    enabled: true,
    allow: undefined,
    authorize: () => ({ allowed: true }),
    logger: silentLogger,
    onResult,
    ...overrides,
  };
  return {
    dispatch,
    execute,
    onResult,
  };
}

describe(
  'topics',
  () => {
    it(
      'builds the topic tree off <baseTopic>/<deviceName>',
      () => {
        const root = rootTopic(
          'catode',
          'lobby-pi',
        );
        expect(root).toBe('catode/lobby-pi');
        expect(statusTopic(root)).toBe('catode/lobby-pi/status');
        expect(commandTopic(root)).toBe('catode/lobby-pi/command');
        expect(commandResultTopic(root)).toBe('catode/lobby-pi/command/result');
        expect(stateTopic(
          root,
          'outputs',
        )).toBe('catode/lobby-pi/state/outputs');
      },
    );

    it(
      'has one command topic for all gateways, which no gateway\'s own tree contains',
      () => {
        expect(sharedCommandTopic('catode')).toBe('catode/command');
        const root = rootTopic(
          'catode',
          'command',
        );
        expect([
          statusTopic(root),
          commandTopic(root),
          commandResultTopic(root),
          stateTopic(
            root,
            'outputs',
          ),
        ]).not.toContain(sharedCommandTopic('catode'));
      },
    );

    it(
      'sanitizes separators/wildcards/whitespace out of a device-name level',
      () => {
        expect(sanitizeTopicLevel('lobby/pi')).toBe('lobby-pi');
        expect(sanitizeTopicLevel('a + b # c')).toBe('a-b-c');
        expect(sanitizeTopicLevel('  spaced  ')).toBe('spaced');
        expect(sanitizeTopicLevel('///')).toBe('catode');
        expect(rootTopic(
          'catode',
          'kitchen/tv',
        )).toBe('catode/kitchen-tv');
      },
    );
  },
);

describe(
  'handleCommandMessage',
  () => {
    it(
      'dispatches a valid command envelope when no allowlist is set',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleCommandMessage(
          JSON.stringify({ 'outputs:refresh': { output: 'main' } }),
          dispatch,
        );
        expect(execute).toHaveBeenCalledWith({ 'outputs:refresh': { output: 'main' } });
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it(
      'ignores inbound commands entirely when command.enabled is false',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub({ enabled: false });
        await handleCommandMessage(
          JSON.stringify({ 'lock:unlock': {} }),
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it(
      'executes a command present in the allowlist',
      async () => {
        const {
          dispatch,
          execute,
        } = dispatchStub({ allow: ['outputs:refresh'] });
        await handleCommandMessage(
          JSON.stringify({ 'outputs:refresh': {} }),
          dispatch,
        );
        expect(execute).toHaveBeenCalledOnce();
      },
    );

    it(
      'rejects a command absent from the allowlist and reports the failure',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub({ allow: ['outputs:refresh'] });
        await handleCommandMessage(
          JSON.stringify({ 'lock:unlock': {} }),
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).toHaveBeenCalledWith(expect.objectContaining({
          ok: false,
          command: 'lock:unlock',
        }));
      },
    );

    it(
      'an empty allowlist denies every command',
      async () => {
        const {
          dispatch,
          execute,
        } = dispatchStub({ allow: [] });
        await handleCommandMessage(
          JSON.stringify({ 'outputs:refresh': {} }),
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
      },
    );

    it(
      'an unauthorized command is denied (role) and reported, without executing',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub({
          authorize: () => ({
            allowed: false,
            reason: 'forbidden',
          }),
        });
        await handleCommandMessage(
          JSON.stringify({ 'settings:set': {} }),
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).toHaveBeenCalledWith(expect.objectContaining({
          ok: false,
          command: 'settings:set',
        }));
      },
    );

    it(
      'authorization runs after the allowlist (allowlisted but unauthorized → denied)',
      async () => {
        const {
          dispatch,
          execute,
        } = dispatchStub({
          allow: ['settings:set'],
          authorize: () => ({
            allowed: false,
            reason: 'forbidden',
          }),
        });
        await handleCommandMessage(
          JSON.stringify({ 'settings:set': {} }),
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
      },
    );

    it(
      'reports invalid JSON without calling execute',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleCommandMessage(
          'not json{',
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
      },
    );

    it(
      'surfaces an execute() failure on the result channel',
      async () => {
        const {
          dispatch,
          onResult,
        } = dispatchStub({
          execute: vi.fn(async () => {
            throw new Error('Unknown command');
          }),
        });
        await handleCommandMessage(
          JSON.stringify({ 'bogus:command': {} }),
          dispatch,
        );
        expect(onResult).toHaveBeenCalledWith(expect.objectContaining({
          ok: false,
          command: 'bogus:command',
          error: 'Unknown command',
        }));
      },
    );
  },
);

describe(
  'handleSharedCommandMessage',
  () => {
    const GATEWAY = {
      name: 'lobby-2',
      labels: [
        'lobby',
        'floor-2',
      ],
    };
    const refresh = { 'outputs:refresh': { output: 'main' } };
    const message = (select: unknown): string => JSON.stringify({
      select,
      command: refresh,
    });

    it(
      'runs the command of a message for all gateways',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleSharedCommandMessage(
          message('all'),
          {
            name: 'spare',
            labels: [],
          },
          dispatch,
        );
        expect(execute).toHaveBeenCalledWith(refresh);
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'its name',
        { name: 'lobby-2' },
      ],
      [
        'one of several names',
        {
          name: {
            $in: [
              'lobby-1',
              'lobby-2',
            ],
          },
        },
      ],
      [
        'the beginning of its name',
        { name: { $regex: '^lobby-' } },
      ],
      [
        'its name in other letter case',
        {
          name: {
            $regex: '^LOBBY-',
            $options: 'i',
          },
        },
      ],
      [
        'a name it does not have',
        { name: { $ne: 'kitchen' } },
      ],
      [
        'names it does not begin with',
        { name: { $not: { $regex: '^kitchen' } } },
      ],
      [
        'one of its labels',
        { labels: 'lobby' },
      ],
      [
        'several labels it has',
        {
          labels: {
            $all: [
              'floor-2',
              'lobby',
            ],
          },
        },
      ],
      [
        'several labels of which it has one',
        {
          labels: {
            $in: [
              'kitchen',
              'lobby',
            ],
          },
        },
      ],
      [
        'labels it does not have',
        { labels: { $nin: ['kitchen'] } },
      ],
      [
        'the beginning of a label',
        { labels: { $regex: '^floor-' } },
      ],
      [
        'the number of its labels',
        { labels: { $size: 2 } },
      ],
      [
        'exactly its list of labels',
        {
          labels: [
            'lobby',
            'floor-2',
          ],
        },
      ],
      [
        'one of two queries',
        {
          $or: [
            { name: 'kitchen' },
            { labels: 'floor-2' },
          ],
        },
      ],
      [
        'its name and a label',
        {
          name: 'lobby-2',
          labels: 'lobby',
        },
      ],
    ])(
      'runs the command when the query selects the gateway by %s',
      async (
        _case,
        select,
      ) => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleSharedCommandMessage(
          message(select),
          GATEWAY,
          dispatch,
        );
        expect(execute).toHaveBeenCalledWith(refresh);
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'names another gateway',
        { name: 'lobby-1' },
      ],
      [
        'names a label the gateway lacks',
        { labels: 'kitchen' },
      ],
      [
        'asks for two labels of which the gateway has one',
        {
          labels: {
            $all: [
              'lobby',
              'kitchen',
            ],
          },
        },
      ],
      [
        'gives a list of labels that is not the whole list of the gateway',
        { labels: ['lobby'] },
      ],
      [
        'asks for its name and a label it lacks',
        {
          $and: [
            { name: 'lobby-2' },
            { labels: 'kitchen' },
          ],
        },
      ],
      [
        'excludes a label the gateway has',
        { $nor: [{ labels: 'lobby' }] },
      ],
    ])(
      'does nothing and reports nothing when the query %s',
      async (
        _case,
        select,
      ) => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleSharedCommandMessage(
          message(select),
          GATEWAY,
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it(
      'applies the allowlist and the role check to a command it is selected for',
      async () => {
        const denied = dispatchStub({ allow: ['lock'] });
        await handleSharedCommandMessage(
          message('all'),
          GATEWAY,
          denied.dispatch,
        );
        expect(denied.execute).not.toHaveBeenCalled();
        expect(denied.onResult).toHaveBeenCalledWith({
          ok: false,
          command: 'outputs:refresh',
          error: 'command \'outputs:refresh\' is not in the MQTT allowlist',
        });

        const forbidden = dispatchStub({
          authorize: () => ({
            allowed: false,
            reason: 'forbidden',
          }),
        });
        await handleSharedCommandMessage(
          message('all'),
          GATEWAY,
          forbidden.dispatch,
        );
        expect(forbidden.execute).not.toHaveBeenCalled();
        expect(forbidden.onResult).toHaveBeenCalledWith(expect.objectContaining({
          ok: false,
          command: 'outputs:refresh',
        }));
      },
    );

    it(
      'ignores the message entirely when command.enabled is false',
      async () => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub({ enabled: false });
        await handleSharedCommandMessage(
          message('all'),
          GATEWAY,
          dispatch,
        );
        await handleSharedCommandMessage(
          'not json{',
          GATEWAY,
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'is not JSON',
        'not json{',
        'invalid JSON',
      ],
      [
        'has no selection',
        JSON.stringify({ command: refresh }),
        'invalid message for many gateways: select:',
      ],
      [
        'selects with an empty query',
        message({}),
        'select: An empty query would select every gateway',
      ],
      [
        'selects with something that is neither "all" nor a query',
        message(['lobby']),
        'select: Must be "all" or a query over `name` and `labels`',
      ],
      [
        'asks about something a gateway does not have',
        message({ nme: { $ne: 'kitchen' } }),
        'select: Unknown key: \'nme\'',
      ],
      [
        'asks about something a gateway does not have inside $or',
        message({ $or: [{ label: 'lobby' }] }),
        'select.$or.0: Unknown key: \'label\'',
      ],
      [
        'uses $where',
        message({ $where: 'process.exit(1)' }),
        'select: Unknown key: \'$where\'',
      ],
      [
        'uses $where for a field',
        message({ name: { $where: 'process.exit(1)' } }),
        'select.name: Unknown key: \'$where\'',
      ],
      [
        'uses an operator that is not offered',
        message({ name: { $lt: 'm' } }),
        'select.name: Unknown key: \'$lt\'',
      ],
      [
        'gives $in a text where a list belongs',
        message({ name: { $in: 'lobby-2' } }),
        'select.name.$in: Invalid input: expected array, received string',
      ],
      [
        'compares a name with a number',
        message({ name: 5 }),
        'select.name: Must be text or a list of texts',
      ],
      [
        'has a pattern that is not a regular expression',
        message({ name: { $regex: '(' } }),
        'select: Invalid regular expression',
      ],
      [
        'has a misspelled key',
        JSON.stringify({
          select: 'all',
          comand: refresh,
        }),
        'invalid message for many gateways: command: Required',
      ],
      [
        'has a key the message does not take',
        JSON.stringify({
          select: 'all',
          command: refresh,
          lables: ['lobby'],
        }),
        'Unknown key: \'lables\'',
      ],
      [
        'is the command alone, as a gateway\'s own topic takes it',
        JSON.stringify(refresh),
        'invalid message for many gateways:',
      ],
    ])(
      'reports a message that %s, whether or not it was meant for the gateway',
      async (
        _case,
        raw,
        error,
      ) => {
        const {
          dispatch,
          execute,
          onResult,
        } = dispatchStub();
        await handleSharedCommandMessage(
          raw,
          GATEWAY,
          dispatch,
        );
        expect(execute).not.toHaveBeenCalled();
        expect(onResult).toHaveBeenCalledWith({
          ok: false,
          command: undefined,
          error: expect.stringContaining(error) as string,
        });
      },
    );

    it(
      'reports a command that fails on the gateway it ran on',
      async () => {
        const {
          dispatch,
          onResult,
        } = dispatchStub({
          execute: vi.fn(async () => {
            throw new Error('Unknown command');
          }),
        });
        await handleSharedCommandMessage(
          message('all'),
          GATEWAY,
          dispatch,
        );
        expect(onResult).toHaveBeenCalledWith({
          ok: false,
          command: 'outputs:refresh',
          error: 'Unknown command',
        });
      },
    );
  },
);

describe(
  'commandAuthorizer',
  () => {
    const COMMAND_ROLES: Record<string, 'viewer' | 'operator' | 'admin'> = {
      'settings:set': 'admin',
      'counter:increment': 'operator',
    };
    const buildAuthz = (): Authorizer =>
      new Authorizer({
        commandRole: (name) => COMMAND_ROLES[name] ?? 'operator',
        queryRole: () => 'viewer',
      });

    it(
      'auth off (no handler) → allows everything, even an admin command',
      () => {
        const authorize = commandAuthorizer(
          new Authenticator(),
          buildAuthz(),
          'viewer',
        );
        expect(authorize('settings:set')).toEqual({ allowed: true });
      },
    );

    it(
      'auth on, role operator → operator command allowed, admin command denied',
      () => {
        const authn = new Authenticator();
        authn.register(() => ({ kind: 'disabled' }));
        const authorize = commandAuthorizer(
          authn,
          buildAuthz(),
          'operator',
        );
        expect(authorize('counter:increment')).toEqual({ allowed: true });
        expect(authorize('settings:set')).toEqual({
          allowed: false,
          reason: 'forbidden',
        });
      },
    );

    it(
      'auth on, role admin → admin command allowed',
      () => {
        const authn = new Authenticator();
        authn.register(() => ({ kind: 'disabled' }));
        const authorize = commandAuthorizer(
          authn,
          buildAuthz(),
          'admin',
        );
        expect(authorize('settings:set')).toEqual({ allowed: true });
      },
    );
  },
);

describe(
  'mqttPlugin lifecycle',
  () => {
    let harness: TestHarness | undefined;

    afterEach(async () => {
      if (harness) {
        await harness.cleanup();
        harness = undefined;
      }
    });

    it(
      'registers a memory-only status slice and tracks connect/disconnect',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-mqtt-',
          plugins: [mqttPlugin],
        });
        await mqttPlugin.onRegister?.(harness.pluginContextFor<MqttConfig>('mqtt'));

        const slice = harness.store.slice<MqttState>('mqtt');
        expect(slice.get()).toEqual({
          connected: false,
          broker: null,
          lastError: null,
        });

        harness.bus.emit(
          'mqtt:connected',
          { broker: 'mqtt://broker:1883' },
        );
        expect(slice.get()).toEqual({
          connected: true,
          broker: 'mqtt://broker:1883',
          lastError: null,
        });

        harness.bus.emit(
          'mqtt:disconnected',
          { error: 'ECONNRESET' },
        );
        expect(slice.get().connected).toBe(false);
        expect(slice.get().lastError).toBe('ECONNRESET');

        harness.bus.emit(
          'mqtt:disconnected',
          {},
        );
        expect(slice.get().lastError).toBe('ECONNRESET');
      },
    );

    it(
      'onStart is a no-op when disabled (default), opening no connection',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-mqtt-',
          plugins: [mqttPlugin],
        });
        const context = harness.pluginContextFor<MqttConfig>('mqtt');
        await mqttPlugin.onRegister?.(context);
        expect(context.config.enabled).toBe(false);
        expect(() => mqttPlugin.onStart?.(context)).not.toThrow();
      },
    );

    it(
      'fails loudly (does not connect) when a TLS file is unreadable on an mqtts broker',
      async () => {
        const h = await createTestHarness({ prefix: 'catode-mqtt-' });
        harness = h;
        const config = mqttConfigSchema.parse({
          enabled: true,
          broker: 'mqtts://localhost:8883',
          tls: { ca: '/nonexistent/catode-mqtt-ca.pem' },
        });
        expect(() => startMqttClient({
          config,
          deviceName: 'tls-test',
          labels: [],
          store: h.store,
          commands: h.commands,
          bus: h.bus,
          logger: h.logger,
          authn: h.authn,
          authz: h.authz,
        })).toThrow(/TLS ca file/);
      },
    );

    it(
      'onStart re-tags a TLS misconfiguration as a fatal plugin:mqtt error',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-mqtt-',
          plugins: [mqttPlugin],
          configRaw: {
            mqtt: {
              enabled: true,
              broker: 'mqtts://localhost:8883',
              tls: { ca: '/nonexistent/catode-mqtt-ca.pem' },
            },
          },
        });
        const context = harness.pluginContextFor<MqttConfig>('mqtt');
        await mqttPlugin.onRegister?.(context);
        let caught: unknown;
        try {
          await mqttPlugin.onStart?.(context);
          expect.unreachable('onStart should throw on a TLS misconfiguration');
        } catch (error) {
          caught = error;
        }
        expect(isAppError(caught)).toBe(true);
        if (isAppError(caught)) {
          expect(caught.name).toBe('MqttStartFailedError');
          expect(caught.component).toBe('plugin:mqtt');
          expect(caught.cause).toBeDefined();
        }
      },
    );
  },
);

describe(
  'mqttConfigSchema defaults',
  () => {
    it(
      'defaults qos to 1 per channel, rejectUnauthorized to true, and stays disabled',
      () => {
        const parsed = mqttConfigSchema.parse({});
        expect(parsed.enabled).toBe(false);
        expect(parsed.qos).toEqual({
          command: 1,
          state: 1,
        });
        expect(parsed.tls.rejectUnauthorized).toBe(true);
        expect(parsed.command.enabled).toBe(true);
      },
    );

    it(
      'accepts independent command/state QoS',
      () => {
        const parsed = mqttConfigSchema.parse({ qos: { state: 0 } });
        expect(parsed.qos).toEqual({
          command: 1,
          state: 0,
        });
      },
    );
  },
);

describe(
  'tls-files check',
  () => {
    let dir: string;
    let readable: string;

    const runCheck = (config: Record<string, unknown>) => mqttPlugin.checks?.find((check) => check.name === 'tls-files')?.run({
      config: mqttConfigSchema.parse(config),
      dataDir: dir,
      deviceName: 'test',
      logger: silentLogger,
    });

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-mqtt-check-',
      ));
      readable = join(
        dir,
        'ca.pem',
      );
      await writeFile(
        readable,
        'pem',
      );
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'reads no file while mqtt is disabled',
      () => {
        expect(runCheck({
          broker: 'mqtts://broker.test:8883',
          tls: { ca: '/nonexistent/ca.pem' },
        })).toEqual({
          status: 'pass',
          message: 'mqtt is disabled',
        });
      },
    );

    it(
      'reads no file when the broker URL has no TLS scheme, as the client does',
      () => {
        expect(runCheck({
          enabled: true,
          broker: 'mqtt://broker.test:1883',
          tls: { ca: '/nonexistent/ca.pem' },
        })).toEqual({
          status: 'pass',
          message: 'the broker URL has no TLS scheme, so no TLS file is read',
        });
      },
    );

    it(
      'passes for a TLS broker when every configured file can be read',
      () => {
        expect(runCheck({
          enabled: true,
          broker: 'mqtts://broker.test:8883',
          tls: {
            ca: readable,
            key: readable,
          },
        })).toEqual({
          status: 'pass',
          message: 'TLS files read: ca, key',
        });
      },
    );

    it.each([
      'ca',
      'cert',
      'key',
    ])(
      'throws the error of the start when tls.%s is set to a file that does not exist',
      (key) => {
        const missing = join(
          dir,
          'missing.pem',
        );

        expect(() => runCheck({
          enabled: true,
          broker: 'mqtts://broker.test:8883',
          tls: { [key]: missing },
        })).toThrow(`Failed to read TLS ${key} file at '${missing}'`);
      },
    );
  },
);
