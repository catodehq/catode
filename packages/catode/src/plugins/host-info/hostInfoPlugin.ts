import { hostname } from 'node:os';
import type { Logger } from '@/core/logger';
import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { hostInfoConfigSchema } from './configSchema';
import { getCpuInfo } from './cpu';
import { gatherNetworkInfo } from './network';
import { getOsInfo } from './os';
import { getSdCardInfo } from './sd';
import type {
  HostInfoConfig,
  HostInfoState,
} from './types';

export const hostInfoResource: ResourceDescriptor = {
  name: 'host-info',
  slice: 'host-info',
  kind: 'singleton',
  description: 'Static host system info (OS, CPU, memory, SD card, network)',
};

export const hostInfoPlugin: Plugin<HostInfoConfig> = {
  name: 'host-info',
  configSchema: hostInfoConfigSchema,
  resources: [hostInfoResource],

  async onRegister(context) {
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
      reducer: (state) => state,
    });
  },
};

export async function gatherHostInfo(
  config: HostInfoConfig,
  deviceName: string,
  logger: Logger,
): Promise<HostInfoState> {
  const [
    os,
    cpu,
    sd,
    network,
  ] = await Promise.all([
    getOsInfo(logger),
    getCpuInfo(
      config.paths.cpuinfo,
      logger,
    ),
    getSdCardInfo(
      config.paths.cid,
      logger,
    ),
    gatherNetworkInfo(
      config.network.interface,
      config.paths.route,
      logger,
    ),
  ]);
  return {
    name: deviceName,
    hostname: hostname(),
    os,
    cpu,
    sd,
    network,
  };
}
