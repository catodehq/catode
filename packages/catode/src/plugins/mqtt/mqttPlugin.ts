import { readFileSync } from 'node:fs';
import { connect } from 'mqtt';
import type {
  IClientOptions,
  MqttClient,
} from 'mqtt';
import type {
  AuthResult,
  Role,
} from '@/core/auth';
import type { Authenticator } from '@/core/authn';
import type {
  Authorizer,
  AuthzDecision,
} from '@/core/authz';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import type { Store } from '@/core/storage';
import { createError } from '@/lib/errors';
import { mqttConfigSchema } from './configSchema';
import {
  commandResultTopic,
  commandTopic,
  rootTopic,
  sanitizeTopicLevel,
  stateTopic,
  statusTopic,
} from './topics';
import type {
  MqttConfig,
  MqttState,
} from './types';

export const mqttPlugin: Plugin<MqttConfig> = {
  name: 'mqtt',
  configSchema: mqttConfigSchema,

  onRegister(context) {
    context.store.register<MqttState>({
      name: 'mqtt',
      initialState: {
        connected: false,
        broker: null,
        lastError: null,
      },
      persistent: false,
      reducer: createReducer<MqttState>({
        'mqtt:connected': (
          state,
          { broker },
        ) => {
          state.connected = true;
          state.broker = broker;
          state.lastError = null;
        },
        'mqtt:disconnected': (
          state,
          payload,
        ) => {
          state.connected = false;
          // Keep the last error on a plain close (no payload error) so the
          // cause of a flap survives the subsequent 'close' event.
          if (payload.error !== undefined) {
            state.lastError = payload.error;
          }
        },
      }),
    });
  },

  onStart(context) {
    const config = context.config;
    if (!config.enabled) {
      context.logger.info('mqtt disabled by config; skipping start');
      return;
    }
    let runtime: MqttRuntime;
    try {
      runtime = startMqttClient({
        config,
        deviceName: context.deviceName,
        store: context.store,
        commands: context.commands,
        bus: context.bus,
        logger: context.logger,
        authn: context.authn,
        authz: context.authz,
      });
    } catch (cause) {
      throw context.createError({
        name: 'MqttStartFailedError',
        message: `mqtt failed to start: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      });
    }
    context.onCleanup(() => runtime.stop());
  },
};

export type MqttClientOptions = {
  config: MqttConfig;
  deviceName: string;
  store: Store;
  commands: CommandRegistry;
  bus: EventBus;
  logger: Logger;
  authn: Authenticator;
  authz: Authorizer;
};

export type MqttRuntime = {
  stop: () => Promise<void>;
};

export function startMqttClient(options: MqttClientOptions): MqttRuntime {
  const {
    config,
    deviceName,
    store,
    commands,
    bus,
    logger,
    authn,
    authz,
  } = options;

  const authorize = commandAuthorizer(
    authn,
    authz,
    config.command.role,
  );

  const root = rootTopic(
    config.baseTopic,
    deviceName,
  );
  const status = statusTopic(root);
  const inbound = commandTopic(root);
  const resultTopic = commandResultTopic(root);
  const commandQos = config.qos.command;
  const stateQos = config.qos.state;

  const registered = new Set(store.getSliceNames());
  const slices = config.state.filter((name) => {
    if (registered.has(name)) {
      return true;
    }
    logger.warn(
      { slice: name },
      'mqtt: configured state slice is not registered; skipping',
    );
    return false;
  });

  const clientId = config.clientId ?? `catode-${sanitizeTopicLevel(deviceName)}`;
  // Built incrementally: optional credentials omitted entirely (exactOptionalPropertyTypes).
  const connectOptions: IClientOptions = {
    clientId,
    will: {
      topic: status,
      payload: Buffer.from('offline'),
      qos: stateQos,
      retain: true,
    },
  };
  if (config.username !== undefined) {
    connectOptions.username = config.username;
  }
  if (config.password !== undefined) {
    connectOptions.password = config.password;
  }
  applyTls(
    connectOptions,
    config,
    logger,
  );
  const client: MqttClient = connect(
    config.broker,
    connectOptions,
  );

  const publishState = (slice: string): void => {
    const value = store.slice<unknown>(slice).get();
    client.publish(
      stateTopic(
        root,
        slice,
      ),
      JSON.stringify(value),
      {
        qos: stateQos,
        retain: config.retain,
      },
    );
  };

  // Set up once — reconnects reuse these listeners rather than stacking duplicates.
  const unsubscribers = slices.map((slice) =>
    store.slice<unknown>(slice).subscribe(
      (state) => state,
      () => publishState(slice),
    ));

  client.on(
    'connect',
    () => {
      logger.info(
        { broker: config.broker },
        'mqtt: connected',
      );
      bus.emit(
        'mqtt:connected',
        { broker: config.broker },
      );
      client.publish(
        status,
        Buffer.from('online'),
        {
          qos: stateQos,
          retain: true,
        },
      );
      client.subscribe(
        inbound,
        { qos: commandQos },
      );
      for (const slice of slices) {
        publishState(slice);
      }
    },
  );

  client.on(
    'message',
    (
      topic,
      payload,
    ) => {
      if (topic !== inbound) {
        return;
      }
      void handleCommandMessage(
        payload.toString(),
        {
          execute: (command) => commands.execute(command),
          enabled: config.command.enabled,
          allow: config.command.allow,
          authorize,
          logger,
          onResult: (result) =>
            client.publish(
              resultTopic,
              JSON.stringify(result),
              { qos: commandQos },
            ),
        },
      );
    },
  );

  client.on(
    'error',
    (error) => {
      logger.warn(
        { error: errorMessage(error) },
        'mqtt: client error',
      );
      bus.emit(
        'mqtt:disconnected',
        { error: errorMessage(error) },
      );
    },
  );

  client.on(
    'close',
    () => {
      bus.emit(
        'mqtt:disconnected',
        {},
      );
    },
  );

  return {
    stop: async () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
      if (client.connected) {
        client.publish(
          status,
          Buffer.from('offline'),
          {
            qos: stateQos,
            retain: true,
          },
        );
      }
      await client.endAsync();
    },
  };
}

export type CommandDispatch = {
  execute: (command: Record<string, unknown>) => Promise<void>;
  enabled: boolean;
  /** `undefined` = any command, `[]` = none. */
  allow: readonly string[] | undefined;
  authorize: (commandName: string) => AuthzDecision;
  logger: Logger;
  onResult?: (result: {
    ok: false;
    command: string | undefined;
    error: string;
  }) => void;
};

export async function handleCommandMessage(
  raw: string,
  dispatch: CommandDispatch,
): Promise<void> {
  if (!dispatch.enabled) {
    dispatch.logger.debug('mqtt: inbound command ignored (command.enabled=false)');
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    fail(
      dispatch,
      undefined,
      `invalid JSON: ${errorMessage(error)}`,
    );
    return;
  }
  const name = envelopeName(parsed);
  if (
    name !== undefined
    && dispatch.allow !== undefined
    && !dispatch.allow.includes(name)
  ) {
    fail(
      dispatch,
      name,
      `command '${name}' is not in the MQTT allowlist`,
    );
    return;
  }
  if (name !== undefined) {
    const decision = dispatch.authorize(name);
    if (!decision.allowed) {
      fail(
        dispatch,
        name,
        `command '${name}' denied (${decision.reason})`,
      );
      return;
    }
  }
  try {
    await dispatch.execute(parsed as Record<string, unknown>);
  } catch (error) {
    fail(
      dispatch,
      name,
      errorMessage(error),
    );
  }
}

export function commandAuthorizer(
  authn: Authenticator,
  authz: Authorizer,
  role: Role,
): (commandName: string) => AuthzDecision {
  return (commandName) => {
    const auth: AuthResult = authn.hasHandler()
      ? {
          kind: 'principal',
          role,
        }
      : { kind: 'disabled' };
    return authz.authorize(
      auth,
      {
        kind: 'command',
        name: commandName,
      },
    );
  };
}

function envelopeName(parsed: unknown): string | undefined {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return undefined;
  }
  const keys = Object.keys(parsed);
  return keys.length === 1 ? keys[0] : undefined;
}

function fail(
  dispatch: CommandDispatch,
  command: string | undefined,
  error: string,
): void {
  dispatch.logger.warn(
    {
      command,
      error,
    },
    'mqtt: command rejected',
  );
  dispatch.onResult?.({
    ok: false,
    command,
    error,
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const SECURE_SCHEME = /^(mqtts|wss|tls|ssl):/i;

function applyTls(
  connectOptions: IClientOptions,
  config: MqttConfig,
  logger: Logger,
): void {
  const tls = config.tls;
  if (!SECURE_SCHEME.test(config.broker)) {
    if (tlsConfigured(tls)) {
      logger.warn(
        { broker: config.broker },
        'mqtt: tls options set but broker URL is not mqtts://; ignoring them',
      );
    }
    return;
  }
  connectOptions.rejectUnauthorized = tls.rejectUnauthorized;
  if (tls.ca !== undefined) {
    connectOptions.ca = readPem(
      tls.ca,
      'ca',
    );
  }
  if (tls.cert !== undefined) {
    connectOptions.cert = readPem(
      tls.cert,
      'cert',
    );
  }
  if (tls.key !== undefined) {
    connectOptions.key = readPem(
      tls.key,
      'key',
    );
  }
  if (tls.servername !== undefined) {
    connectOptions.servername = tls.servername;
  }
}

function tlsConfigured(tls: MqttConfig['tls']): boolean {
  return tls.ca !== undefined
    || tls.cert !== undefined
    || tls.key !== undefined
    || tls.servername !== undefined
    || tls.rejectUnauthorized !== true;
}

function readPem(
  path: string,
  label: 'ca' | 'cert' | 'key',
): Buffer {
  try {
    return readFileSync(path);
  } catch (error) {
    throw createError({
      name: 'MqttTlsFileError',
      message: `Failed to read TLS ${label} file at '${path}'`,
      cause: error,
      metadata: { path },
    });
  }
}
