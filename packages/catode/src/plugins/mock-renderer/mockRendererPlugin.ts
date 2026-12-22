import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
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

  async onStart(context) {
    const config = context.config;
    if (!config.enabled) {
      context.logger.info('mock-renderer not enabled; skipping start');
      return;
    }

    const { startMockClient } = await import('./runtime');
    const client = startMockClient({
      url: config.url,
      bus: context.bus,
      logger: context.logger,
      reconnectDelayMs: DEFAULT_RECONNECT_DELAY_MS,
    });
    context.onCleanup(client.stop);
  },
};
