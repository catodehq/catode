import WebSocket from 'ws';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import type {
  StateSyncPayload,
  WSMessage,
} from '@/wire';
import { mockRendererConfigSchema } from './configSchema';
import type {
  MockRendererConfig,
  MockRendererState,
} from './types';

const DEFAULT_RECONNECT_DELAY_MS = 1000;

export const mockRendererPlugin: Plugin<MockRendererConfig> = {
  name: 'mock-renderer',
  configSchema: mockRendererConfigSchema,
  dependencies: ['renderer-bridge'],

  onRegister(context) {
    context.store.register<MockRendererState>({
      name: 'mock-renderer',
      initialState: {
        connected: false,
        stateSyncCount: 0,
        refreshCount: 0,
        lastStateSync: null,
        lastRefreshScreen: null,
      },
      persistent: false,
      reducer: createReducer<MockRendererState>({
        'mock-renderer:connected': (state) => {
          state.connected = true;
        },
        'mock-renderer:disconnected': (state) => {
          state.connected = false;
        },
        'mock-renderer:state-synced': (
          state,
          payload,
        ) => {
          state.stateSyncCount += 1;
          state.lastStateSync = payload as MockRendererState['lastStateSync'];
        },
        'mock-renderer:refresh-received': (
          state,
          { screen },
        ) => {
          state.refreshCount += 1;
          state.lastRefreshScreen = screen;
        },
      }),
    });
  },

  onStart(context) {
    const config = context.config;
    if (!config.enabled) {
      context.logger.info('mock-renderer not enabled; skipping start');
      return;
    }

    const client = startMockClient({
      url: config.url,
      bus: context.bus,
      logger: context.logger,
      reconnectDelayMs: DEFAULT_RECONNECT_DELAY_MS,
    });
    context.onCleanup(client.stop);
  },
};

export type MockClientOptions = {
  url: string;
  bus: EventBus;
  logger: Logger;
  reconnectDelayMs: number;
};

export type MockClient = {
  stop: () => void;
};

export function startMockClient(options: MockClientOptions): MockClient {
  let stopped = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;

  const connect = (): void => {
    if (stopped) {
      return;
    }
    const next = new WebSocket(options.url);
    socket = next;
    next.on(
      'open',
      () => {
        options.bus.emit('mock-renderer:connected');
      },
    );
    next.on(
      'message',
      (data: WebSocket.RawData) => {
        handleMessage(
          options.bus,
          data.toString(),
          options.logger,
        );
      },
    );
    next.on(
      'close',
      () => {
        if (socket === next) {
          socket = null;
        }
        options.bus.emit('mock-renderer:disconnected');
        if (stopped) {
          return;
        }
        reconnectTimer = setTimeout(
          () => {
            reconnectTimer = null;
            connect();
          },
          options.reconnectDelayMs,
        );
      },
    );
    next.on(
      'error',
      (error) => {
        // failed connects fire on every reconnect cycle; 'close' handler reacts
        options.logger.debug(
          { error: error instanceof Error ? error.message : String(error) },
          'mock-renderer ws error',
        );
      },
    );
  };

  connect();

  return {
    stop: () => {
      stopped = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket !== null) {
        socket.close();
      }
    },
  };
}

export function handleMessage(
  bus: EventBus,
  raw: string,
  logger: Logger,
): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'mock-renderer received non-JSON frame',
    );
    return;
  }
  if (parsed === null || typeof parsed !== 'object' || !('type' in parsed)) {
    logger.warn(
      { message: parsed },
      'mock-renderer received message without type',
    );
    return;
  }
  const message = parsed as WSMessage;
  if (message.type === 'state_sync') {
    bus.emit(
      'mock-renderer:state-synced',
      message.payload as StateSyncPayload,
    );
  } else if (message.type === 'refresh') {
    bus.emit(
      'mock-renderer:refresh-received',
      message.payload,
    );
  } else {
    logger.warn(
      { message },
      'mock-renderer received unknown message type',
    );
  }
}
