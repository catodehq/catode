import { randomUUID } from 'node:crypto';
import {
  readdir,
  stat,
  unlink,
} from 'node:fs/promises';
import { join } from 'node:path';
import parseDuration from 'parse-duration';
import sharp from 'sharp';
import type { Logger } from '@/core/logger';
import type { Plugin } from '@/core/plugin';
import {
  createReducer,
  writeFileAtomic,
} from '@/core/storage';
import { z } from '@/core/zod';
import { rendererNameSchema } from '@/schemas';
import { registerScreenshotsRestRoutes } from './restRoutes';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

const THUMB_WIDTH = 640;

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
    keepFor: z
      .string()
      .min(1)
      .optional()
      .refine(
        (value) => {
          if (value === undefined) {
            return true;
          }
          const parsed = parseDuration(value);
          return parsed != null && Number.isFinite(parsed) && parsed > 0;
        },
        { message: 'keepFor must be a positive duration string (e.g. "1h", "7d")' },
      ),
  })
  .refine(
    (value) => value.keepLast !== undefined || value.keepFor !== undefined,
    { message: 'Provide at least one of `keepLast` or `keepFor`' },
  );

export const screenshotsPlugin: Plugin = {
  name: 'screenshots',
  dependencies: ['renderer-bridge'],
  httpRoutes: registerScreenshotsRestRoutes,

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

    const baseDir = join(
      context.dataDir,
      'screenshots',
    );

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
          ? Math.round(parseDuration(keepFor)!)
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
  },

  async onStart(context) {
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
  },
};

async function persistScreenshot(
  payload: { renderer: string;
    png: string; },
  baseDir: string,
  context: { logger: { error: (obj: object, msg: string) => void };
    bus: { emit: (name: 'screenshots:saved', payload: { entry: ScreenshotEntry }) => void }; },
): Promise<void> {
  try {
    // Renderer name validated here to prevent path traversal via attacker-controlled values.
    const renderer = rendererNameSchema.parse(payload.renderer);
    const buf = Buffer.from(
      payload.png,
      'base64',
    );
    const meta = await sharp(buf).metadata();
    const takenAt = new Date();
    const stem = takenAt.toISOString().replace(
      /[:.]/g,
      '-',
    );
    const dir = join(
      baseDir,
      renderer,
    );
    const path = join(
      dir,
      `${stem}.png`,
    );
    const thumbPath = join(
      dir,
      `${stem}.thumb.png`,
    );
    const thumb = await sharp(buf)
      .resize(
        THUMB_WIDTH,
        null,
        { fit: 'inside' },
      )
      .png()
      .toBuffer();

    await writeFileAtomic(
      path,
      buf,
    );
    await writeFileAtomic(
      thumbPath,
      thumb,
    );

    const entry: ScreenshotEntry = {
      id: randomUUID(),
      renderer,
      takenAt: takenAt.toISOString(),
      path,
      thumbPath,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      bytes: buf.byteLength,
      latest: true, // placeholder; the reducer is authoritative for this field
    };
    context.bus.emit(
      'screenshots:saved',
      { entry },
    );
  } catch (error) {
    context.logger.error(
      {
        err: error,
        renderer: payload.renderer,
      },
      'failed to persist screenshot',
    );
  }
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

async function scanScreenshots(
  baseDir: string,
  logger: Logger,
): Promise<ScreenshotsState> {
  let rendererDirs: string[];
  try {
    const entries = await readdir(
      baseDir,
      { withFileTypes: true },
    );
    rendererDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw error;
  }

  const result: ScreenshotsState = {};
  for (const renderer of rendererDirs) {
    // Defense in depth against manually dropped traversal directories.
    const parsed = rendererNameSchema.safeParse(renderer);
    if (!parsed.success) {
      logger.warn(
        { renderer },
        'screenshots: skipping non-conforming directory during scan',
      );
      continue;
    }
    const dir = join(
      baseDir,
      renderer,
    );
    const files = await readdir(dir);
    const pngs = files.filter((f) => f.endsWith('.png') && !f.endsWith('.thumb.png'));
    const entries: ScreenshotEntry[] = [];
    for (const file of pngs) {
      const stem = file.slice(
        0,
        -'.png'.length,
      );
      const takenAt = stemToIso(stem);
      if (takenAt === null) {
        logger.warn(
          {
            file,
            renderer,
          },
          'screenshots: skipping file with unparseable timestamp stem',
        );
        continue;
      }
      const path = join(
        dir,
        file,
      );
      const thumbPath = join(
        dir,
        `${stem}.thumb.png`,
      );
      try {
        const [
          stats,
          meta,
        ] = await Promise.all([
          stat(path),
          sharp(path).metadata(),
        ]);
        entries.push({
          id: randomUUID(),
          renderer,
          takenAt,
          path,
          thumbPath,
          width: meta.width ?? 0,
          height: meta.height ?? 0,
          bytes: stats.size,
          latest: false,
        });
      } catch (error) {
        logger.warn(
          {
            error,
            path,
          },
          'screenshots: failed to read file during scan; skipping',
        );
      }
    }
    if (entries.length > 0) {
      entries.sort((
        a,
        b,
      ) => b.takenAt.localeCompare(a.takenAt)); // descending: newest first
      entries[0]!.latest = true;
      result[renderer] = entries;
    }
  }
  return result;
}

// Reverses the ISO→stem transform: YYYY-MM-DDTHH:MM:SS.sssZ → YYYY-MM-DDTHH-MM-SS-sssZ
function stemToIso(stem: string): string | null {
  const match = stem.match(/^(\d{4}-\d{2}-\d{2}T)(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/);
  if (match === null) {
    return null;
  }
  const [
    ,
    date,
    h,
    m,
    s,
    ms,
  ] = match;
  return `${date}${h}:${m}:${s}.${ms}Z`;
}
