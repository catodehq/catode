import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { WebSocket } from 'ws';
import { wsAuthnRequest } from '@/core/authn';
import type { AuthzDecision } from '@/core/authz';
import { contentPath } from '@/core/content';
import type {
  HttpRequest,
  HttpServer,
  RequestCommands,
} from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import {
  createError,
  plainMessage,
} from '@/lib/errors';
import type {
  RendererBridgeConfig,
  IdentifyRequest,
  RendererTarget,
  WSClientMessage,
  WSMessage,
} from './types';

const WS_OPEN = 1; // WebSocket.OPEN — using a literal so we don't have to import the global type
const WS_POLICY_VIOLATION = 1008; // RFC 6455 close code — auth rejection
const HEARTBEAT_INTERVAL_MS = 30_000;

const BRIDGE_READ_OP = 'renderer-bridge';

export type HeartbeatSocket = {
  ping: () => void;
  terminate: () => void;
  on: (event: 'pong', listener: () => void) => void;
};

export async function startBridge(context: PluginContext<RendererBridgeConfig>): Promise<void> {
  const config = context.config;
  const host = config.host;
  const port = config.port;

  const trustProxy = config.trustProxy.length > 0;
  const app = Fastify({
    logger: false,
    forceCloseConnections: true,
    ...(trustProxy ? { trustProxy: config.trustProxy } : {}),
  });
  context.onCleanup(async () => {
    await app.close();
  });
  await app.register(websocket);

  await mountContent(
    app as unknown as HttpServer,
    context,
  );

  const slices = collectRendererSlices(context);
  const sockets = new Set<WebSocket>();

  const send = (message: WSMessage): void => {
    if (sockets.size === 0) {
      return;
    }
    const data = JSON.stringify(message);
    for (const socket of sockets) {
      if (socket.readyState === WS_OPEN) {
        socket.send(data);
      }
    }
  };

  app.get(
    '/',
    { websocket: true },
    (
      socket,
      request,
    ) => {
      void (async () => {
        const decision = await authorizeBridgeConnection(
          context,
          request as HttpRequest,
          trustProxy,
        );
        if (!decision.allowed) {
          context.logger.warn(
            { reason: decision.reason },
            'renderer-bridge: rejected connection',
          );
          socket.close(
            WS_POLICY_VIOLATION,
            'unauthorized',
          );
          return;
        }
        // Socket may have closed during the async auth await; don't add a dead socket to the set.
        if (socket.readyState !== WS_OPEN) {
          return;
        }

        sockets.add(socket);

        socket.send(JSON.stringify(buildStateSync(
          context,
          slices,
        )));

        const stopHeartbeat = setupHeartbeat(
          socket,
          HEARTBEAT_INTERVAL_MS,
        );

        socket.on(
          'message',
          (raw: Buffer) => {
            handleClientMessage(
              context,
              raw,
            );
          },
        );

        socket.on(
          'close',
          () => {
            stopHeartbeat();
            sockets.delete(socket);
          },
        );
      })();
    },
  );

  const cleanupListeners = setupBridgeListeners(
    context,
    slices,
    send,
  );

  context.onCleanup(cleanupListeners);

  await app.listen({
    host,
    port,
  });
  context.logger.info(
    {
      host,
      port,
    },
    'renderer-bridge listening',
  );
  context.methods.addresses.provide(
    context,
    [
      {
        name: 'renderers',
        title: 'Renderer bridge',
        protocol: 'ws',
        host,
        port,
      },
    ],
  );
}

export function setupHeartbeat(
  socket: HeartbeatSocket,
  intervalMs: number,
): () => void {
  let alive = true;
  socket.on(
    'pong',
    () => {
      alive = true;
    },
  );
  const interval = setInterval(
    () => {
      if (!alive) {
        socket.terminate();
        return;
      }
      alive = false;
      socket.ping();
    },
    intervalMs,
  );
  return () => clearInterval(interval);
}

export function collectRendererSlices(context: PluginContext): string[] {
  const registered = new Set(context.store.getSliceNames());
  const slices = new Set<string>();
  for (const plugin of context.plugins) {
    for (const slice of plugin.rendererSlices ?? []) {
      if (!registered.has(slice)) {
        throw context.createError({
          name: 'RendererSliceMissingError',
          message: `Plugin '${plugin.name}' declares renderer slice '${slice}', which is not registered`,
          metadata: {
            plugin: plugin.name,
            slice,
          },
        });
      }
      slices.add(slice);
    }
  }
  return [...slices];
}

export function buildStateSync(
  context: PluginContext,
  slices: readonly string[],
): Extract<WSMessage, { type: 'state_sync' }> {
  const payload: Record<string, unknown> = {};
  for (const slice of slices) {
    payload[slice] = context.store.slice(slice).get();
  }
  return {
    type: 'state_sync',
    payload,
  };
}

export function setupBridgeListeners(
  context: PluginContext,
  slices: readonly string[],
  send: (message: WSMessage) => void,
): () => void {
  const onAnyChange = (): void => {
    send(buildStateSync(
      context,
      slices,
    ));
  };

  const unsubscribes = slices.map((slice) => context.store
    .slice(slice)
    .subscribe(
      (state) => state,
      onAnyChange,
    ));

  const refreshHandler = (payload: { output: string }): void => {
    send({
      type: 'refresh',
      payload,
    });
  };
  context.bus.on(
    'outputs:refreshed',
    refreshHandler,
  );

  const screenshotRequestedHandler = (): void => {
    send({ type: 'screenshot:capture' });
  };
  context.bus.on(
    'screenshots:requested',
    screenshotRequestedHandler,
  );

  const restartRequestedHandler = (payload: RendererTarget): void => {
    send({
      type: 'restart',
      payload,
    });
  };
  context.bus.on(
    'renderer-bridge:restart-requested',
    restartRequestedHandler,
  );

  const identifyRequestedHandler = (payload: IdentifyRequest): void => {
    send({
      type: 'identify',
      payload,
    });
  };
  context.bus.on(
    'renderer-bridge:identify-requested',
    identifyRequestedHandler,
  );

  return (): void => {
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
    context.bus.off(
      'outputs:refreshed',
      refreshHandler,
    );
    context.bus.off(
      'screenshots:requested',
      screenshotRequestedHandler,
    );
    context.bus.off(
      'renderer-bridge:restart-requested',
      restartRequestedHandler,
    );
    context.bus.off(
      'renderer-bridge:identify-requested',
      identifyRequestedHandler,
    );
  };
}

export function handleClientMessage(
  context: PluginContext,
  raw: Buffer | string,
): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  } catch (error) {
    context.logger.warn(
      { error },
      'renderer-bridge: invalid JSON from client',
    );
    return;
  }
  if (!isClientMessage(parsed)) {
    context.logger.warn(
      { message: parsed },
      'renderer-bridge: unknown client message',
    );
    return;
  }
  if (parsed.type === 'screenshot') {
    context.bus.emit(
      'screenshots:received',
      {
        renderer: parsed.payload.renderer,
        png: parsed.payload.png,
      },
    );
  }
}

export async function authorizeBridgeConnection(
  context: PluginContext,
  request: HttpRequest,
  trustProxy = false,
): Promise<AuthzDecision> {
  const auth = await context.authn.authenticate(wsAuthnRequest(
    request,
    trustProxy,
  ));
  return context.authz.authorize(
    auth,
    {
      kind: 'read',
      name: BRIDGE_READ_OP,
    },
  );
}

function isClientMessage(value: unknown): value is WSClientMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const message = value as Record<string, unknown>;
  if (message.type !== 'screenshot') {
    return false;
  }
  const payload = message.payload as Record<string, unknown> | undefined;
  return (
    typeof payload === 'object'
    && payload !== null
    && typeof payload.renderer === 'string'
    && typeof payload.png === 'string'
  );
}

export async function mountContent(
  app: HttpServer,
  context: PluginContext,
): Promise<void> {
  const commands: RequestCommands = {
    execute: () => Promise.reject(context.createError({
      name: 'ContentCommandUnavailableError',
      message: 'A content route has no caller to run a command as: content is served without authentication. '
        + 'Use context.commands.execute to run one for everybody',
    })),
  };
  app.decorateRequest(
    'commands',
    { getter: () => commands },
  );
  for (const [
    plugin,
    routes,
  ] of context.content.mounts()) {
    try {
      await app.register(
        async (scope) => {
          scope.setValidatorCompiler(validatorCompiler);
          scope.setSerializerCompiler(serializerCompiler);
          scope.addHook(
            'onError',
            async (
              request,
              _reply,
              error,
            ) => {
              if ((error.statusCode ?? 500) < 500) {
                return;
              }
              context.logger.error(
                {
                  contentPlugin: plugin,
                  url: request.url,
                  error,
                },
                'plugin content route failed',
              );
            },
          );
          await routes(scope);
        },
        { prefix: `/${contentPath(plugin)}` },
      );
    } catch (error) {
      throw createError({
        name: 'ContentMountFailedError',
        component: `plugin:${plugin}`,
        message: `Content of plugin '${plugin}' cannot be served: ${plainMessage(error)}`,
        cause: error,
        metadata: { plugin },
      });
    }
  }
}
