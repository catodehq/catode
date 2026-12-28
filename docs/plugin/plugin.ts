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
import { serveSite } from './serve';

const configSchema = z.object({
  host: z.string().default('127.0.0.1').meta({
    title: 'Bind host',
    description: 'Interface the docs server listens on.',
  }),
  port: z.number().int().min(1).max(65_535).default(5042).meta({
    title: 'Port',
    description: 'TCP port the docs server listens on.',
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
  description: 'Serve this documentation from this machine, for the version that is installed',
  service: { description: 'catode docs' },
  async run(
    _argv,
    ctx,
  ) {
    const app = await ctx.buildApp({ logger: createLogger({ level: 'silent' }) });
    app.config.finalize(app.logger);
    const {
      host,
      port,
    } = app.config.getPluginValue('docs') as DocsConfig;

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
  dependencies: ['addresses'],
  tools: [docsTool],

  // Runs in the gateway, which does not serve the docs: the entry says where `catode docs` listens when it runs.
  onStart(context) {
    context.methods.addresses.provide(
      context,
      [
        {
          name: 'site',
          title: 'Documentation',
          protocol: 'http',
          host: context.config.host,
          port: context.config.port,
        },
      ],
    );
  },
};
