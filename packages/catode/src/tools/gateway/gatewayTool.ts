import type { Tool } from '@/cli';
import { exitAfter } from '@/cli/exitAfter';
import { ensureAppError } from '@/lib/errors';
import { startGateway } from './startGateway';

const EXIT_DEADLINE_MS = 5000;

export const gatewayTool: Tool = {
  name: 'gateway',
  description: 'Run the gateway',
  service: { description: 'catode gateway' },
  builder: (yargs) => yargs
    .option(
      'config',
      {
        type: 'string',
        describe: 'Path to the configuration file',
      },
    )
    .option(
      'data-dir',
      {
        type: 'string',
        describe: 'Directory for state, screenshots and generated schemas',
      },
    )
    .option(
      'plugins-dir',
      {
        type: 'string',
        describe: 'Directory of the installed plugins (default: <data-dir>/plugins)',
      },
    )
    .option(
      'name',
      {
        type: 'string',
        describe: 'Name of this gateway, for example in MQTT topics (default: the hostname)',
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
        describe: 'Log level',
      },
    )
    .option(
      'logger.pretty',
      {
        type: 'boolean',
        describe: 'Format the log for reading in a terminal',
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
