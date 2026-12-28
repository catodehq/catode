import { randomUUID } from 'node:crypto';
import {
  readdir,
  stat,
} from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Logger } from '@/core/logger';
import { writeFileAtomic } from '@/core/storage';
import { rendererNameSchema } from '@/schemas';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

const THUMB_WIDTH = 640;

// libvips chooses a decoder from the bytes it is given, and those come from a bridge client. Only its PNG decoder may run.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({ operation: ['VipsForeignLoadPng'] });

export async function persistScreenshot(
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
        error,
        renderer: payload.renderer,
      },
      'failed to persist screenshot',
    );
  }
}

export async function scanScreenshots(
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
