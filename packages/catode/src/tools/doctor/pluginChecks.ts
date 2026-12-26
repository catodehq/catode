import type {
  Plugin,
  PluginCheck,
  PluginCheckContext,
  PluginCheckResult,
} from '@/core/plugin';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import type { App } from '@/createApp';
import { plainMessage } from '@/lib/errors';
import type {
  DoctorCheck,
  DoctorStatus,
} from './DoctorTool';

export const PLUGIN_CHECK_TIMEOUT_MS = 5000;

const resultSchema = z.object({
  status: z.enum([
    'ok',
    'warn',
    'fail',
  ]),
  message: z.string().optional(),
});

type Outcome = {
  status: PluginCheckResult['status'];
  message: string;
};

const DOCTOR_STATUS: Record<PluginCheckResult['status'], DoctorStatus> = {
  ok: 'pass',
  warn: 'warn',
  fail: 'fail',
};

export async function runPluginChecks(
  plugins: readonly Plugin[],
  app: Pick<App, 'config' | 'dataDir' | 'deviceName'>,
  timeoutMs: number,
): Promise<DoctorCheck[]> {
  return Promise.all(plugins.flatMap((plugin) => {
    const context: PluginCheckContext = {
      config: app.config.getPluginValue(plugin.name),
      dataDir: app.dataDir,
      deviceName: app.deviceName,
    };
    return (plugin.checks ?? []).map(async (check) => {
      const outcome = await settle(
        check,
        context,
        timeoutMs,
      );
      return {
        name: `check:${plugin.name}:${check.name}`,
        status: DOCTOR_STATUS[outcome.status],
        message: outcome.message,
      };
    });
  }));
}

async function settle(
  check: PluginCheck,
  context: PluginCheckContext,
  timeoutMs: number,
): Promise<Outcome> {
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<Outcome>((resolve) => {
    timer = setTimeout(
      () => {
        resolve({
          status: 'fail',
          message: `did not finish within ${String(timeoutMs / 1000)} s`,
        });
      },
      timeoutMs,
    );
  });
  try {
    return await Promise.race([
      returned(
        check,
        context,
      ),
      timedOut,
    ]);
  } catch (error) {
    return {
      status: 'fail',
      message: plainMessage(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function returned(
  check: PluginCheck,
  context: PluginCheckContext,
): Promise<Outcome> {
  const parsed = resultSchema.safeParse(await check.run(context));
  return parsed.success
    ? {
        status: parsed.data.status,
        message: parsed.data.message ?? '',
      }
    : {
        status: 'fail',
        message: `did not return a check result ({ status: 'ok' | 'warn' | 'fail', message? }): ${describeIssues(parsed.error)}`,
      };
}
