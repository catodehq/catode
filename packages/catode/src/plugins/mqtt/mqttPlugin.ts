import { checkFilesReadable } from '@/core/plugin';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { mqttConfigSchema } from './configSchema';
import { usesTls } from './tls';
import type {
  MqttConfig,
  MqttState,
} from './types';

export const mqttPlugin: Plugin<MqttConfig> = {
  name: 'mqtt',
  configSchema: mqttConfigSchema,
  checks: [
    {
      name: 'tls-files',
      run: ({ config }) => {
        if (!config.enabled) {
          return {
            status: 'ok',
            message: 'mqtt is disabled',
          };
        }
        if (!usesTls(config.broker)) {
          return {
            status: 'ok',
            message: 'the broker URL has no TLS scheme (mqtts://, wss://), so no TLS file is read',
          };
        }
        return checkFilesReadable({
          'tls.ca': config.tls.ca,
          'tls.cert': config.tls.cert,
          'tls.key': config.tls.key,
        });
      },
    },
  ],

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

  async onStart(context) {
    const config = context.config;
    if (!config.enabled) {
      context.logger.info('mqtt disabled by config; skipping start');
      return;
    }
    const { startMqttClient } = await import('./runtime');
    try {
      const client = startMqttClient({
        config,
        deviceName: context.deviceName,
        store: context.store,
        commands: context.commands,
        bus: context.bus,
        logger: context.logger,
        authn: context.authn,
        authz: context.authz,
      });
      context.onCleanup(() => client.stop());
    } catch (cause) {
      throw context.createError({
        name: 'MqttStartFailedError',
        message: `mqtt failed to start: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      });
    }
  },
};
