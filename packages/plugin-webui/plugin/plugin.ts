import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import {
  createLogger,
  z,
} from '@catode/catode';
import type {
  Plugin,
  Tool,
} from '@catode/catode';

const configSchema = z.object({
  host: z.string().default('127.0.0.1').meta({
    title: 'Bind host',
    description: 'Interface the web UI server listens on. Set `0.0.0.0` to reach it from other machines; '
      + 'the browser then calls the REST API on that same hostname, so `rest-api.host` must be reachable too.',
  }),
  port: z.number().int().min(0).max(65_535).default(5041).meta({
    title: 'Port',
    description: 'TCP port the web UI server listens on.',
  }),
});

type WebuiConfig = z.infer<typeof configSchema>;

const APP_DIR = fileURLToPath(new URL(
  './app/',
  import.meta.url,
));

// What the browser needs to find the gateway: it combines this port with the hostname it loaded the UI from.
const RUNTIME_CONFIG_PATH = '/config.json';

const isLoopback = (host: string): boolean => host === 'localhost' || host === '::1' || host.startsWith('127.');

const webuiTool: Tool = {
  name: 'webui',
  description: 'Serve the web admin UI (a separate process; the UI talks to the gateway\'s REST API directly)',
  service: { description: 'catode web UI' },
  async run(
    _argv,
    ctx,
  ) {
    const app = await ctx.buildApp({ logger: createLogger({ level: 'silent' }) });
    app.config.finalize(app.logger);
    const config = app.config.getPluginValue('webui') as WebuiConfig;
    const restApi = app.config.getPluginValue('rest-api') as {
      host: string;
      port: number;
    };
    if (!isLoopback(config.host) && isLoopback(restApi.host)) {
      process.stderr.write(`warning: the web UI listens on ${config.host} but rest-api.host is ${restApi.host}; `
        + 'browsers on other machines will load the UI and then fail to reach the API.\n');
    }

    const serveApp = sirv(
      APP_DIR,
      { single: true },
    );
    const server = createServer((
      request,
      response,
    ) => {
      if (request.url === RUNTIME_CONFIG_PATH) {
        response.writeHead(
          200,
          {
            'content-type': 'application/json',
            'cache-control': 'no-store',
          },
        );
        response.end(JSON.stringify({ apiPort: restApi.port }));
        return;
      }
      serveApp(
        request,
        response,
      );
    });

    await new Promise<void>((
      listening,
      failed,
    ) => {
      server.once(
        'error',
        failed,
      );
      server.listen(
        config.port,
        config.host,
        listening,
      );
    });
    process.stdout.write(`catode web UI on http://${config.host}:${String(config.port)}/ (REST API on port ${String(restApi.port)})\n`);

    await new Promise<void>((stopped) => {
      const stop = (): void => {
        server.close(() => {
          stopped();
        });
        server.closeAllConnections();
      };
      process.once(
        'SIGINT',
        stop,
      );
      process.once(
        'SIGTERM',
        stop,
      );
    });
  },
};

export const plugin: Plugin<WebuiConfig> = {
  name: 'webui',
  configSchema,
  tools: [webuiTool],
};
