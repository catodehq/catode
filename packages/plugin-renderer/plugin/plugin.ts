import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  createLogger,
  rendererNameSchema,
  z,
} from '@catode/catode';
import type {
  Plugin,
  Tool,
} from '@catode/catode';
import {
  electronArgs,
  localBridgeUrl,
} from './launch';
import type { BridgeAddress } from './launch';

const configSchema = z.object({
  'bridge-url': z.string().optional().meta({
    title: 'Bridge URL',
    description: 'WebSocket URL of the gateway, for example `ws://192.168.1.20:5100/`. By default, the renderer connects to the gateway on the same computer.',
  }),
  name: rendererNameSchema.default('main').meta({
    title: 'Renderer name',
    description: 'Name of this renderer. Screenshots are stored by renderer name.',
  }),
  token: z.string().optional().meta({
    title: 'Access token',
    description: 'Access token for the gateway. Required if authentication is enabled and the renderer runs on a different computer.',
  }),
  'reconnect-ms': z.number().int().positive().default(1000).meta({
    title: 'Reconnect interval',
    description: 'Time between connection attempts in milliseconds',
  }),
  fullscreen: z.boolean().default(true).meta({
    title: 'Fullscreen',
    description: 'Show the renderer in full screen on the primary display. If disabled, the window has the size `width` x `height`.',
  }),
  kiosk: z.boolean().default(false).meta({
    title: 'Kiosk mode',
    description: 'Use the kiosk mode of Electron: full screen without window controls and window manager shortcuts',
  }),
  width: z.number().int().positive().default(1920).meta({
    title: 'Window width',
    description: 'Width of the window in pixels if `fullscreen` is disabled',
  }),
  height: z.number().int().positive().default(1080).meta({
    title: 'Window height',
    description: 'Height of the window in pixels if `fullscreen` is disabled',
  }),
  devtools: z.boolean().default(false).meta({
    title: 'DevTools',
    description: 'Open the Chromium DevTools',
  }),
  splash: z.boolean().default(true).meta({
    title: 'Splash at the start',
    description: 'Show the start screen when the renderer starts, until 10 seconds after it has connected to the gateway. The start screen contains the names of the renderer and the gateway and the URL of the web UI. If disabled, it is only shown by the command `renderer-bridge:identify-renderers`.',
  }),
});

type RendererConfig = z.infer<typeof configSchema>;

const DEFAULT_BRIDGE: BridgeAddress = {
  host: '127.0.0.1',
  port: 5100,
};

const MAIN_SCRIPT = fileURLToPath(new URL(
  './main.cjs',
  import.meta.url,
));

// Resolved when the tool runs, not when the plugin loads: the first lookup downloads Electron if it is missing.
const electronBinary = (): string => createRequire(import.meta.url)('electron') as string;

const rendererTool: Tool = {
  name: 'renderer',
  description: 'Paint this machine\'s display: an Electron window that shows what the gateway tells it to',
  service: { description: 'catode renderer' },
  async run(
    _argv,
    ctx,
  ) {
    const app = await ctx.buildApp({ logger: createLogger({ level: 'silent' }) });
    app.config.finalize(app.logger);
    const config = app.config.getPluginValue('renderer') as RendererConfig;
    const bridgeUrl = config['bridge-url']
      ?? localBridgeUrl((app.config.getPluginValue('renderer-bridge') as BridgeAddress | undefined) ?? DEFAULT_BRIDGE);

    // An inherited ELECTRON_RUN_AS_NODE would make Electron start as plain Node.
    const {
      ELECTRON_RUN_AS_NODE: _runAsNode,
      ...env
    } = process.env;
    process.stdout.write(`catode renderer '${config.name}' -> ${bridgeUrl}\n`);
    const child = spawn(
      electronBinary(),
      [
        MAIN_SCRIPT,
        ...electronArgs(
          config,
          bridgeUrl,
        ),
      ],
      {
        stdio: 'inherit',
        env,
      },
    );

    return new Promise<number>((exited) => {
      let stopping = false;
      for (const signal of [
        'SIGINT',
        'SIGTERM',
      ] as const) {
        process.on(
          signal,
          () => {
            stopping = true;
            child.kill(signal);
          },
        );
      }
      child.on(
        'error',
        (error) => {
          process.stderr.write(`error: Electron could not be started: ${error.message}\n`);
          exited(1);
        },
      );
      child.on(
        'exit',
        (code) => {
          exited(code ?? (stopping ? 0 : 1));
        },
      );
    });
  },
};

export const plugin: Plugin<RendererConfig> = {
  name: 'renderer',
  configSchema,
  tools: [rendererTool],
};
