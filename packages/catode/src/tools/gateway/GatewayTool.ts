import type { Tool } from '@/cli';
import { ensureAppError } from '@/lib/errors';
import { startGateway } from './startGateway';

const EXIT_DEADLINE_MS = 5000;

/**
 * A stopped gateway must end its process: a handle some plugin left open would
 * keep it alive, and a service manager would go on reporting it as running.
 * The timer is unreferenced, so it only ever fires in that case.
 */
export function exitAfter(
  deadlineMs: number,
  onStuck: () => void,
): void {
  setTimeout(
    () => {
      onStuck();
      process.exit();
    },
    deadlineMs,
  ).unref();
}

export const gatewayTool: Tool = {
  name: 'gateway',
  description: 'Run the catode service (the long-running display gateway)',
  service: { description: 'catode gateway' },
  builder: (yargs) => yargs
    .option(
      'config',
      {
        type: 'string',
        describe: 'Path to a JSON config file',
      },
    )
    .option(
      'data-dir',
      {
        type: 'string',
        describe: 'Directory for persisted state, screenshots, and runtime schemas',
      },
    )
    .option(
      'plugins-dir',
      {
        type: 'string',
        describe: 'Directory holding installed plugins (default: <data-dir>/plugins)',
      },
    )
    .option(
      'name',
      {
        type: 'string',
        describe: 'Instance/device name (MQTT topics, host-info); defaults to the OS hostname',
      },
    )
    .option(
      'logger.level',
      {
        choices: [
          'debug',
          'info',
          'warn',
          'error',
        ] as const,
        describe: 'pino log level',
      },
    )
    .option(
      'logger.pretty',
      {
        type: 'boolean',
        describe: 'Pretty-print logs via pino-pretty',
      },
    ),
  async run(
    _argv,
    ctx,
  ) {
    const {
      app,
      isStarted,
    } = await startGateway(ctx);
    const exitIfStuck = (): void => {
      exitAfter(
        EXIT_DEADLINE_MS,
        () => {
          app.logger.error('gateway is stopped but something keeps the process alive; exiting');
        },
      );
    };

    if (!isStarted) {
      exitIfStuck();
      return 1;
    }

    let shuttingDown = false;
    const shutdown = async (signal: string): Promise<void> => {
      if (shuttingDown) {
        return;
      }
      shuttingDown = true;
      process.exitCode = await app.stop(signal);
      exitIfStuck();
    };

    process.on(
      'SIGINT',
      () => void shutdown('SIGINT'),
    );
    process.on(
      'SIGTERM',
      () => void shutdown('SIGTERM'),
    );

    // Log stray throws through pino instead of crashing; a stale display beats a black one.
    process.on(
      'uncaughtException',
      (error) => {
        app.logger.error(
          {
            error: ensureAppError(
              error,
              {
                name: 'UncaughtExceptionError',
                metadata: { origin: 'uncaughtException' },
              },
            ),
          },
          'uncaught exception; staying up',
        );
      },
    );
    process.on(
      'unhandledRejection',
      (reason) => {
        app.logger.error(
          {
            error: ensureAppError(
              reason,
              {
                name: 'UnhandledRejectionError',
                metadata: { origin: 'unhandledRejection' },
              },
            ),
          },
          'unhandled rejection; staying up',
        );
      },
    );
  },
};
