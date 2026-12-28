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
import {
  bindHost,
  runtimeConfig,
  unreachableApiWarning,
  urlHost,
  webuiAddress,
} from './serve';
import type { RestApiAddress } from './serve';

const configSchema = z.object({
  host: z.string().optional().meta({
    title: 'Bind host',
    description: 'Interface the web UI server listens on. Unset, it follows `rest-api.host`: the browser calls '
      + 'the REST API directly on the hostname it loaded the UI from, so the two have to be reachable together.',
  }),
  port: z.number().int().min(1).max(65_535).default(5041).meta({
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
    const restApi = app.config.getPluginValue('rest-api') as RestApiAddress;
    const host = bindHost(
      config,
      restApi,
    );
    const warning = unreachableApiWarning(
      host,
      restApi,
    );
    if (warning !== null) {
      process.stderr.write(`${warning}\n`);
    }
    const served = JSON.stringify(runtimeConfig(restApi));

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
        response.end(served);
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
        host,
        listening,
      );
    });
    process.stdout.write(`catode web UI on http://${urlHost(host)}:${String(config.port)}/ (REST API on port ${String(restApi.port)})\n`);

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
  dependencies: [
    'addresses',
    'rest-api',
  ],
  tools: [webuiTool],

  // Runs in the gateway, which has not started the web UI: the entry says where `catode webui` listens when it runs.
  onStart(context) {
    const restApi = context.queries.read(
      'addresses:get',
      { name: 'rest-api:api' },
    );
    if (restApi === undefined) {
      return;
    }
    context.methods.addresses.provide(
      context,
      [
        webuiAddress(
          context.config,
          restApi,
        ),
      ],
    );
  },
};
