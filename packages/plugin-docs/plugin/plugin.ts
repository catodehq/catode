import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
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
  docsAddress,
} from './address';
import type { RestApiSettings } from './address';
import { serveSite } from './serve';

const configSchema = z.object({
  host: z.string().optional().meta({
    title: 'Bind host',
    description: 'IP address that the documentation server listens on. The default is the value of `rest-api.host`, so one setting decides whether other computers can reach this one. While the REST API is disabled the default is `127.0.0.1`.',
  }),
  port: z.number().int().min(1).max(65_535).default(5042).meta({
    title: 'Port',
    description: 'Port of the documentation server',
  }),
});

type DocsConfig = z.infer<typeof configSchema>;

const SITE_DIR = fileURLToPath(new URL(
  './site/',
  import.meta.url,
));

const urlHost = (host: string): string => (host.includes(':') ? `[${host}]` : host);

const docsTool: Tool = {
  name: 'docs',
  description: 'Serve the documentation for the installed version',
  service: { description: 'catode docs' },
  async run(
    _argv,
    ctx,
  ) {
    const app = await ctx.buildApp({ logger: createLogger({ level: 'silent' }) });
    app.config.finalize(app.logger);
    const config = app.config.getPluginValue('docs') as DocsConfig;
    const restApi = app.config.getPluginValue('rest-api') as RestApiSettings;
    const host = bindHost(
      config,
      restApi.enabled === false ? undefined : restApi,
    );
    const { port } = config;

    const server = createServer(serveSite(SITE_DIR));
    await new Promise<void>((
      listening,
      failed,
    ) => {
      server.once(
        'error',
        failed,
      );
      server.listen(
        port,
        host,
        listening,
      );
    });
    process.stdout.write(`catode docs on http://${urlHost(host)}:${String(port)}/\n`);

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

export const plugin: Plugin<DocsConfig> = {
  name: 'docs',
  configSchema,
  dependencies: [
    'addresses',
    'rest-api',
  ],
  tools: [docsTool],

  // Runs in the gateway, which does not serve the docs: the entry says where `catode docs` listens when it runs.
  onStart(context) {
    context.methods.addresses.provide(
      context,
      [
        docsAddress(
          context.config,
          context.queries.read(
            'addresses:get',
            { name: 'rest-api:api' },
          ),
        ),
      ],
    );
  },
};
