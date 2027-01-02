import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  join,
  resolve,
} from 'node:path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { isPlainObject } from '@/core/utils';
import { createError } from '@/lib/errors';

export type LoadConfigOptions = {
  argv?: string[];
  defaults?: Record<string, unknown>;
  env?: NodeJS.ProcessEnv;
};

export const HOME_ENV = 'CATODE_HOME';

/**
 * An installed catode keeps everything under one directory, named by
 * `CATODE_HOME`. When it is set, the data dir, plugins dir and config file
 * default to fixed places inside it, so the command behaves the same from any
 * working directory. Unset (a source checkout), nothing here applies.
 */
export function catodeHome(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const home = env[HOME_ENV];
  return home === undefined || home === '' ? undefined : resolve(home);
}

function homeLayout(home: string | undefined): {
  defaults: Record<string, unknown>;
  configPath?: string;
} {
  if (home === undefined) {
    return { defaults: {} };
  }
  const configPath = join(
    home,
    'config.json',
  );
  return {
    defaults: {
      'data-dir': join(
        home,
        'data',
      ),
      'plugins-dir': join(
        home,
        'plugins',
      ),
    },
    ...(existsSync(configPath) ? { configPath } : {}),
  };
}

export async function loadConfigRaw(options: LoadConfigOptions = {}): Promise<Record<string, unknown>> {
  const argv = options.argv ?? hideBin(process.argv);
  const parsed = parseCliArgs(argv);

  const home = homeLayout(catodeHome(options.env));
  const configPath = parsed.config ?? home.configPath;
  const fileConfig = configPath !== undefined ? await readJsonFile(configPath) : {};

  const cliConfig = cliConfigOf(parsed);

  return deepMerge(
    options.defaults ?? {},
    home.defaults,
    fileConfig,
    cliConfig,
  );
}

type ParsedArgv = Record<string, unknown> & {
  config?: string;
};

const META_KEYS = new Set([
  '_',
  '$0',
  'config',
]);

const STRING_OPTIONS: Record<string, string> = {
  config: 'Path to JSON config file',
  'data-dir': 'Data directory',
  'plugins-dir': 'Installed-plugins directory',
};

// Given once or more than once, each of these is a list: `--labels lobby` and `--labels lobby --labels floor-2`.
const LIST_OPTIONS: Record<string, string> = { labels: 'Labels of this gateway' };

function parseCliArgs(argv: string[]): ParsedArgv {
  return yargs(argv)
    .options(Object.fromEntries(Object.entries(STRING_OPTIONS).map(([
      name,
      describe,
    ]) => [
      name,
      {
        type: 'string' as const,
        describe,
      },
    ])))
    .options(Object.fromEntries(Object.entries(LIST_OPTIONS).map(([
      name,
      describe,
    ]) => [
      name,
      {
        type: 'array' as const,
        string: true,
        describe,
      },
    ])))
    .parserConfiguration({
      // Without this, `--data-dir foo` expands to `argv.dataDir`, breaking the kebab config key convention.
      'camel-case-expansion': false,
      'strip-aliased': true,
    })
    .help(false)
    .version(false)
    .parseSync() as ParsedArgv;
}

function cliConfigOf(parsed: ParsedArgv): Record<string, unknown> {
  return Object.fromEntries(Object.entries(parsed)
    .filter(([key]) => !META_KEYS.has(key))
    .map(([
      key,
      value,
    ]) => [
      key,
      key in STRING_OPTIONS ? value : withBooleans(value),
    ]));
}

// The command line has no types. yargs reads a number from its text; this does the same for `true` and `false`.
function withBooleans(value: unknown): unknown {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.map(withBooleans);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([
      key,
      nested,
    ]) => [
      key,
      withBooleans(nested),
    ]));
  }
  return value;
}

async function readJsonFile(path: string): Promise<Record<string, unknown>> {
  const content = await readFile(
    path,
    'utf8',
  );
  if (content.trim() === '') {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw createError({
      name: 'ConfigFileInvalidJsonError',
      component: 'config',
      message: `Config file '${path}' is not valid JSON: ${message}`,
      cause: error,
      metadata: { path },
    });
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createError({
      name: 'ConfigFileShapeError',
      component: 'config',
      message: `Config file '${path}' must contain a JSON object`,
      metadata: { path },
    });
  }
  const record = { ...(parsed as Record<string, unknown>) };
  delete record.$schema;
  return record;
}

export function deepMerge<T extends Record<string, unknown>>(...sources: Array<Partial<T> | Record<string, unknown> | undefined>): T {
  const result: Record<string, unknown> = {};
  for (const source of sources) {
    if (!source) {
      continue;
    }
    for (const key of Object.keys(source)) {
      const incoming = (source as Record<string, unknown>)[key];
      const existing = result[key];
      if (isPlainObject(existing) && isPlainObject(incoming)) {
        result[key] = deepMerge(
          existing,
          incoming,
        );
      } else if (incoming !== undefined) {
        result[key] = incoming;
      }
    }
  }
  return result as T;
}
