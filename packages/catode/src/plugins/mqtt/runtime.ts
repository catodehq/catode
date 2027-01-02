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
import type { Store } from '@/core/storage';
import { readSharedCommand } from './sharedCommand';
import type { GatewayIdentity } from './sharedCommand';
import { readTlsFiles } from './tls';
import {
  commandResultTopic,
  commandTopic,
  rootTopic,
  sanitizeTopicLevel,
  sharedCommandTopic,
  stateTopic,
  statusTopic,
} from './topics';
import type { MqttConfig } from './types';

export type MqttClientOptions = {
  config: MqttConfig;
  deviceName: string;
  labels: readonly string[];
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
    labels,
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
  const sharedInbound = sharedCommandTopic(config.baseTopic);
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
        [
          inbound,
          sharedInbound,
        ],
        { qos: commandQos },
      );
      for (const slice of slices) {
        publishState(slice);
      }
    },
  );

  const dispatch: CommandDispatch = {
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
  };

  client.on(
    'message',
    (
      topic,
      payload,
    ) => {
      if (topic === inbound) {
        void handleCommandMessage(
          payload.toString(),
          dispatch,
        );
      }
      if (topic === sharedInbound) {
        void handleSharedCommandMessage(
          payload.toString(),
          {
            name: deviceName,
            labels,
          },
          dispatch,
        );
      }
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
  execute: (command: Record<string, unknown>) => Promise<unknown>;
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
  const parsed = parseMessage(
    raw,
    dispatch,
  );
  if (parsed !== undefined) {
    await runCommand(
      parsed.value,
      dispatch,
    );
  }
}

/**
 * A message on the topic every gateway reads. A gateway it does not select does nothing and reports nothing; a
 * message that cannot be read is reported by every gateway, since none can tell whether it was meant.
 */
export async function handleSharedCommandMessage(
  raw: string,
  gateway: GatewayIdentity,
  dispatch: CommandDispatch,
): Promise<void> {
  const parsed = parseMessage(
    raw,
    dispatch,
  );
  if (parsed === undefined) {
    return;
  }
  const shared = readSharedCommand(
    parsed.value,
    gateway,
  );
  if (!shared.ok) {
    fail(
      dispatch,
      undefined,
      `invalid message for many gateways: ${shared.error}`,
    );
    return;
  }
  if (!shared.selected) {
    dispatch.logger.debug('mqtt: command for many gateways does not select this one');
    return;
  }
  await runCommand(
    shared.command,
    dispatch,
  );
}

function parseMessage(
  raw: string,
  dispatch: CommandDispatch,
): { value: unknown } | undefined {
  if (!dispatch.enabled) {
    dispatch.logger.debug('mqtt: inbound command ignored (command.enabled=false)');
    return undefined;
  }
  try {
    return { value: JSON.parse(raw) as unknown };
  } catch (error) {
    fail(
      dispatch,
      undefined,
      `invalid JSON: ${errorMessage(error)}`,
    );
    return undefined;
  }
}

async function runCommand(
  parsed: unknown,
  dispatch: CommandDispatch,
): Promise<void> {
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
          via: 'config',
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

function applyTls(
  connectOptions: IClientOptions,
  config: MqttConfig,
  logger: Logger,
): void {
  const tls = config.tls;
  const files = readTlsFiles(config);
  if (files === undefined) {
    if (tlsConfigured(tls)) {
      logger.warn(
        { broker: config.broker },
        'mqtt: tls options set but broker URL is not mqtts://; ignoring them',
      );
    }
    return;
  }
  connectOptions.rejectUnauthorized = tls.rejectUnauthorized;
  Object.assign(
    connectOptions,
    files,
  );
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
