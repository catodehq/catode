import type {
  Plugin,
  PluginCheck,
  PluginCheckContext,
  PluginCheckResult,
} from '@/core/plugin';
import {
  describeIssues,
  isTimeoutError,
  runWithTimeout,
} from '@/core/utils';
import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import type { App } from '@/createApp';
import { plainMessage } from '@/lib/errors';
import type { DoctorCheck } from './DoctorTool';

export const PLUGIN_CHECK_TIMEOUT_MS = 5000;

const resultSchema: ZodType<PluginCheckResult> = z.object({
  status: z.enum([
    'pass',
    'warn',
    'fail',
  ]),
  message: z.string().exactOptional(),
});

export async function runPluginChecks(
  plugins: readonly Plugin[],
  app: Pick<App, 'config' | 'dataDir' | 'deviceName' | 'logger'>,
  timeoutMs = PLUGIN_CHECK_TIMEOUT_MS,
): Promise<DoctorCheck[]> {
  return Promise.all(plugins.flatMap((plugin) => {
    const context: PluginCheckContext = {
      config: app.config.getPluginValue(plugin.name),
      dataDir: app.dataDir,
      deviceName: app.deviceName,
      logger: app.logger.child({ plugin: plugin.name }),
    };
    return (plugin.checks ?? []).map(async (check) => {
      const result = await settle(
        check,
        context,
        timeoutMs,
      );
      return {
        name: `check:${plugin.name}:${check.name}`,
        status: result.status,
        message: result.message ?? '',
        pluginCheck: {
          plugin: plugin.name,
          check: check.name,
        },
      };
    });
  }));
}

async function settle(
  check: PluginCheck,
  context: PluginCheckContext,
  timeoutMs: number,
): Promise<PluginCheckResult> {
  try {
    const parsed = resultSchema.safeParse(await runWithTimeout(
      () => check.run(context),
      timeoutMs,
    ));
    return parsed.success
      ? parsed.data
      : {
          status: 'fail',
          message: `did not return a check result ({ status: 'pass' | 'warn' | 'fail', message? }): ${describeIssues(parsed.error)}`,
        };
  } catch (error) {
    return {
      status: 'fail',
      message: isTimeoutError(error) ? `did not finish within ${String(timeoutMs / 1000)} s` : plainMessage(error),
    };
  }
}
