import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { hostInfoConfigSchema } from './configSchema';
import type {
  HostInfoConfig,
  HostInfoState,
} from './types';

export const hostInfoResource: ResourceDescriptor = {
  name: 'host-info',
  slice: 'host-info',
  kind: 'singleton',
  description: 'Information about the gateway computer: operating system, CPU, memory, SD card and network interfaces',
};

const NETWORK_POLL_MS = 10_000;

export const hostInfoPlugin: Plugin<HostInfoConfig> = {
  name: 'host-info',
  configSchema: hostInfoConfigSchema,
  resources: [hostInfoResource],
  rendererSlices: ['host-info'],
  checks: [
    {
      name: 'gather',
      run: async ({
        config,
        deviceName,
        logger,
      }) => {
        const { gatherHostInfo } = await import('./runtime');
        await gatherHostInfo(
          config,
          deviceName,
          logger,
        );
        return {
          status: 'pass',
          message: 'host info gathered',
        };
      },
    },
  ],

  async onRegister(context) {
    const { gatherHostInfo } = await import('./runtime');
    let info: HostInfoState;
    try {
      info = await gatherHostInfo(
        context.config,
        context.deviceName,
        context.logger,
      );
    } catch (cause) {
      throw context.createError({
        name: 'HostInfoGatheringFailedError',
        message: `Failed to gather host info: ${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      });
    }
    context.store.register<HostInfoState>({
      name: 'host-info',
      initialState: info,
      persistent: false,
      reducer: createReducer<HostInfoState>({
        'host-info:network-changed': (
          state,
          { network },
        ) => {
          state.network = network;
        },
      }),
    });

    context.queries.register({
      name: 'host-info:get',
      description: 'Information about the gateway computer: names, operating system, CPU, SD card and network',
      slices: ['host-info'],
      schema: z.object({}),
      select: ({ 'host-info': hostInfo }: { 'host-info': HostInfoState }) => hostInfo,
    });
  },

  async onStart(context) {
    const { refreshNetwork } = await import('./runtime');
    let failing = false;
    const timer = setInterval(
      () => {
        refreshNetwork(context).then(
          () => {
            failing = false;
          },
          (error: unknown) => {
            if (!failing) {
              context.logger.warn(
                { error },
                'host-info: reading the network interfaces failed; keeping the last known state',
              );
            }
            failing = true;
          },
        );
      },
      NETWORK_POLL_MS,
    );
    context.onCleanup(() => clearInterval(timer));
  },
};
