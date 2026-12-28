import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { cmd } from '@/core/command';
import type { Command } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  durationMs,
  rendererNameSchema,
} from '@/schemas';
import {
  keepForSchema,
  screenshotsConfigSchema,
} from './configSchema';
import { registerScreenshotsRestRoutes } from './restRoutes';
import {
  DEFAULT_RENDERER,
  findLatestScreenshot,
  findScreenshot,
  listLatestScreenshots,
  listScreenshots,
} from './selectors';
import type {
  ScreenshotEntry,
  ScreenshotsConfig,
  ScreenshotsState,
} from './types';

export const screenshotEntrySchema = z.object({
  id: z.string(),
  renderer: z.string(),
  takenAt: z.string(),
  path: z.string(),
  thumbPath: z.string(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  latest: z.boolean(),
});

export const cleanupSchema = z
  .object({
    renderer: rendererNameSchema.optional(),
    keepLast: z.number().int().positive().optional(),
    keepFor: keepForSchema.optional(),
  })
  .refine(
    (value) => value.keepLast !== undefined || value.keepFor !== undefined,
    { message: 'Provide at least one of `keepLast` or `keepFor`' },
  );

export const latestSchema = z.object({ renderer: rendererNameSchema.default(DEFAULT_RENDERER) });

type ScreenshotsSlices = { screenshots: ScreenshotsState };

export const screenshotsPlugin: Plugin<ScreenshotsConfig> = {
  name: 'screenshots',
  configSchema: screenshotsConfigSchema,
  dependencies: ['renderer-bridge'],
  httpRoutes: registerScreenshotsRestRoutes,
  checks: [
    {
      name: 'cleanup',
      run: ({ config }) => {
        if (config.capture !== undefined && config.cleanup === undefined) {
          return {
            status: 'warn',
            message: `a screenshot is taken every ${config.capture.every} and screenshots.cleanup is not set: nothing in this config removes old ones`,
          };
        }
        return {
          status: 'pass',
          message: config.cleanup === undefined
            ? 'no automatic capture'
            : `old screenshots are removed every ${config.cleanup.every}`,
        };
      },
    },
  ],

  onRegister(context) {
    const slice = context.store.register<ScreenshotsState>({
      name: 'screenshots',
      initialState: {},
      persistent: false,
      reducer: createReducer<ScreenshotsState>({
        'screenshots:loaded': (
          _state,
          { byRenderer },
        ) => byRenderer,
        'screenshots:saved': (
          state,
          { entry },
        ) => {
          const list = state[entry.renderer] ?? [];
          if (list[0] !== undefined) {
            list[0].latest = false;
          }
          list.unshift({
            ...entry,
            latest: true,
          });
          state[entry.renderer] = list;
        },
        'screenshots:pruned': (
          state,
          {
            renderer,
            kept,
          },
        ) => {
          if (kept.length === 0) {
            delete state[renderer];
            return;
          }
          state[renderer] = kept.map((
            entry,
            index,
          ) => ({
            ...entry,
            latest: index === 0,
          }));
        },
      }),
    });

    context.queries.register({
      name: 'screenshots:list',
      description: 'Every archived screenshot of every renderer, newest first per renderer.',
      slices: ['screenshots'],
      schema: z.object({}),
      select: ({ screenshots }: ScreenshotsSlices) => listScreenshots(screenshots),
    });

    context.queries.register({
      name: 'screenshots:latest-per-renderer',
      description: 'The newest screenshot of every renderer that has one.',
      slices: ['screenshots'],
      schema: z.object({}),
      select: ({ screenshots }: ScreenshotsSlices) => listLatestScreenshots(screenshots),
    });

    context.queries.register({
      name: 'screenshots:get',
      description: 'One archived screenshot by its id.',
      slices: ['screenshots'],
      schema: z.object({ id: z.string().min(1) }),
      select: (
        { screenshots }: ScreenshotsSlices,
        { id },
      ) => findScreenshot(
        screenshots,
        id,
      ),
    });

    context.queries.register({
      name: 'screenshots:latest',
      description: 'The newest screenshot of one renderer (`main` unless named).',
      slices: ['screenshots'],
      schema: latestSchema,
      select: (
        { screenshots }: ScreenshotsSlices,
        { renderer },
      ) => findLatestScreenshot(
        screenshots,
        renderer,
      ),
    });

    context.commands.register({
      name: 'screenshots:capture',
      description: 'Broadcast a capture request to all connected renderers. Fire-and-forget; results land asynchronously via the bus.',
      schema: z.object({}),
      handler: () => {
        context.bus.emit(
          'screenshots:requested',
          {},
        );
      },
    });

    context.commands.register({
      name: 'screenshots:cleanup',
      description: 'Prune archived screenshots. Keeps an entry if it is among the newest `keepLast` for its renderer OR was taken within the last `keepFor` duration. Provide one criterion or both. Optional `renderer` restricts scope to a single renderer.',
      schema: cleanupSchema,
      handler: async ({
        renderer,
        keepLast,
        keepFor,
      }) => {
        const keepForMs = keepFor !== undefined
          ? durationMs(keepFor)
          : undefined;
        const now = Date.now();
        const state = slice.get();
        const targets = renderer !== undefined
          ? (state[renderer] !== undefined ? [renderer] : [])
          : Object.keys(state);

        for (const name of targets) {
          const entries = state[name] ?? [];
          const kept: ScreenshotEntry[] = [];
          const dropped: ScreenshotEntry[] = [];
          entries.forEach((
            entry,
            index,
          ) => {
            const withinKeepLast = keepLast !== undefined && index < keepLast;
            const withinKeepFor = keepForMs !== undefined
              && now - new Date(entry.takenAt).getTime() <= keepForMs;
            if (withinKeepLast || withinKeepFor) {
              kept.push(entry);
            } else {
              dropped.push(entry);
            }
          });
          if (dropped.length === 0) {
            continue;
          }
          await Promise.all(dropped.map(async (entry) => {
            await unlinkSilent(
              entry.path,
              context.logger,
            );
            await unlinkSilent(
              entry.thumbPath,
              context.logger,
            );
          }));
          context.bus.emit(
            'screenshots:pruned',
            {
              renderer: name,
              kept,
            },
          );
        }
      },
    });
  },

  async onStart(context) {
    const {
      persistScreenshot,
      scanScreenshots,
    } = await import('./runtime');
    const baseDir = join(
      context.dataDir,
      'screenshots',
    );
    const byRenderer = await scanScreenshots(
      baseDir,
      context.logger,
    );
    if (Object.keys(byRenderer).length > 0) {
      context.bus.emit(
        'screenshots:loaded',
        { byRenderer },
      );
    }

    const receivedHandler = (payload: { renderer: string;
      png: string; }): void => {
      void persistScreenshot(
        payload,
        baseDir,
        context,
      );
    };
    context.bus.on(
      'screenshots:received',
      receivedHandler,
    );
    context.onCleanup(() => {
      context.bus.off(
        'screenshots:received',
        receivedHandler,
      );
    });

    const {
      capture,
      cleanup,
    } = context.config;
    if (capture !== undefined) {
      runEvery(
        context,
        capture.every,
        cmd(
          'screenshots:capture',
          {},
        ),
      );
    }
    if (cleanup !== undefined) {
      const removeOld = cmd(
        'screenshots:cleanup',
        {
          keepLast: cleanup['keep-last'],
          keepFor: cleanup['keep-for'],
        },
      );
      runLogged(
        context,
        removeOld,
      );
      runEvery(
        context,
        cleanup.every,
        removeOld,
      );
    }
  },
};

function runEvery(
  context: PluginContext<ScreenshotsConfig>,
  every: string,
  command: Command,
): void {
  const timer = setInterval(
    () => {
      runLogged(
        context,
        command,
      );
    },
    durationMs(every),
  );
  context.onCleanup(() => clearInterval(timer));
}

function runLogged(
  context: PluginContext<ScreenshotsConfig>,
  command: Command,
): void {
  context.commands.execute(command).catch((error: unknown) => {
    context.logger.error(
      {
        error,
        command,
      },
      'screenshots: an automatic run failed',
    );
  });
}

async function unlinkSilent(
  path: string,
  logger: { warn: (obj: object, msg: string) => void },
): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    logger.warn(
      {
        error,
        path,
      },
      'screenshots: unlink failed during cleanup',
    );
  }
}
