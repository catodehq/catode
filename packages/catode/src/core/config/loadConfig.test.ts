import {
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  deepMerge,
  loadConfigRaw,
} from './loadConfig';

describe(
  'loadConfigRaw',
  () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-config-',
      ));
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'defaults the data dir, plugins dir and config file to places inside CATODE_HOME',
      async () => {
        await writeFile(
          join(
            dir,
            'config.json',
          ),
          JSON.stringify({ name: 'lobby' }),
        );
        const raw = await loadConfigRaw({
          argv: [],
          env: { CATODE_HOME: dir },
        });
        expect(raw).toEqual({
          'data-dir': join(
            dir,
            'data',
          ),
          'plugins-dir': join(
            dir,
            'plugins',
          ),
          name: 'lobby',
        });
      },
    );

    it(
      'lets flags and an explicit --config win over the CATODE_HOME layout',
      async () => {
        await writeFile(
          join(
            dir,
            'config.json',
          ),
          JSON.stringify({ name: 'from-home' }),
        );
        const other = join(
          dir,
          'other.json',
        );
        await writeFile(
          other,
          JSON.stringify({ name: 'from-flag' }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            other,
            '--data-dir',
            '/srv/elsewhere',
          ],
          env: { CATODE_HOME: dir },
        });
        expect(raw['name']).toBe('from-flag');
        expect(raw['data-dir']).toBe('/srv/elsewhere');
        expect(raw['plugins-dir']).toBe(join(
          dir,
          'plugins',
        ));
      },
    );

    it(
      'applies no home layout when CATODE_HOME is unset or empty, and tolerates a home without a config file',
      async () => {
        expect(await loadConfigRaw({
          argv: [],
          env: {},
        })).toEqual({});
        expect(await loadConfigRaw({
          argv: [],
          env: { CATODE_HOME: '' },
        })).toEqual({});
        expect((await loadConfigRaw({
          argv: [],
          env: { CATODE_HOME: dir },
        }))['data-dir']).toBe(join(
          dir,
          'data',
        ));
      },
    );

    it(
      'returns empty record when nothing is provided',
      async () => {
        const raw = await loadConfigRaw({ argv: [] });
        expect(raw).toEqual({});
      },
    );

    it(
      'JSON file content is included in the result',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({
            'data-dir': '/var/lib/catode',
            logger: { level: 'debug' },
          }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        });
        expect(raw['data-dir']).toBe('/var/lib/catode');
        expect((raw.logger as Record<string, unknown>).level).toBe('debug');
      },
    );

    it(
      'CLI overrides JSON',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({ 'data-dir': '/from/file' }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
            '--data-dir',
            '/from/cli',
          ],
        });
        expect(raw['data-dir']).toBe('/from/cli');
      },
    );

    it(
      'CLI dot notation maps to nested config',
      async () => {
        const raw = await loadConfigRaw({
          argv: [
            '--logger.level',
            'warn',
            '--logger.pretty',
          ],
        });
        const logger = raw.logger as Record<string, unknown>;
        expect(logger.level).toBe('warn');
        expect(logger.pretty).toBe(true);
      },
    );

    it(
      'reads --labels as a list, given once or more than once',
      async () => {
        expect(await loadConfigRaw({
          argv: [
            '--labels',
            'lobby',
          ],
        })).toEqual({ labels: ['lobby'] });
        expect(await loadConfigRaw({
          argv: [
            '--labels',
            'lobby',
            '--labels',
            'floor-2',
            '--name',
            'kitchen',
          ],
        })).toEqual({
          labels: [
            'lobby',
            'floor-2',
          ],
          name: 'kitchen',
        });
      },
    );

    it(
      'reads true and false given as the value of a flag as booleans, at any depth',
      async () => {
        const raw = await loadConfigRaw({
          argv: [
            '--renderer.splash',
            'false',
            '--renderer.kiosk=true',
            '--mqtt.tls.rejectUnauthorized',
            'false',
            '--logger.pretty',
            'false',
          ],
        });
        expect(raw).toEqual({
          renderer: {
            splash: false,
            kiosk: true,
          },
          mqtt: { tls: { rejectUnauthorized: false } },
          logger: { pretty: false },
        });
      },
    );

    it(
      'keeps a bare flag and its --no- form as they were',
      async () => {
        const raw = await loadConfigRaw({
          argv: [
            '--renderer.kiosk',
            '--no-renderer.splash',
          ],
        });
        expect(raw).toEqual({
          renderer: {
            kiosk: true,
            splash: false,
          },
        });
      },
    );

    it(
      'reads booleans inside a flag given more than once',
      async () => {
        const raw = await loadConfigRaw({
          argv: [
            '--acme.flags',
            'true',
            '--acme.flags',
            'later',
          ],
        });
        expect(raw).toEqual({
          acme: {
            flags: [
              true,
              'later',
            ],
          },
        });
      },
    );

    it(
      'leaves the text of an option declared as a string, and of a config file, as it is',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({ renderer: { splash: 'false' } }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
            '--data-dir',
            'true',
            '--plugins-dir',
            'false',
          ],
        });
        expect(raw).toEqual({
          'data-dir': 'true',
          'plugins-dir': 'false',
          renderer: { splash: 'false' },
        });
      },
    );

    it(
      'unknown CLI flags pass through (for plugin use)',
      async () => {
        const raw = await loadConfigRaw({
          argv: [
            '--mqtt.server',
            'mqtt://broker:1883',
          ],
        });
        expect((raw.mqtt as Record<string, unknown>).server).toBe('mqtt://broker:1883');
      },
    );

    it(
      'JSON plugin keys merge with CLI plugin overrides',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({
            mqtt: {
              server: 'mqtt://from-file',
              prefix: 'tvs',
            },
          }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
            '--mqtt.server',
            'mqtt://from-cli',
          ],
        });
        const mqtt = raw.mqtt as Record<string, unknown>;
        expect(mqtt.server).toBe('mqtt://from-cli');
        expect(mqtt.prefix).toBe('tvs');
      },
    );

    it(
      '--config path itself is not present in returned config',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({ 'data-dir': '/x' }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        });
        expect(raw.config).toBeUndefined();
      },
    );

    it(
      'throws when config file is malformed',
      async () => {
        const path = join(
          dir,
          'broken.json',
        );
        await writeFile(
          path,
          '{ "foo":',
        );
        await expect(loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        })).rejects.toThrow(/not valid JSON/);
      },
    );

    it(
      'throws when config file is not an object',
      async () => {
        const path = join(
          dir,
          'array.json',
        );
        await writeFile(
          path,
          JSON.stringify([
            'one',
            'two',
          ]),
        );
        await expect(loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        })).rejects.toThrow(/must contain a JSON object/);
      },
    );

    it(
      'empty JSON file is treated as empty config',
      async () => {
        const path = join(
          dir,
          'empty.json',
        );
        await writeFile(
          path,
          '',
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        });
        expect(raw).toEqual({});
      },
    );

    it(
      'strips $schema from JSON before merge so it does not leak through',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({
            $schema: './config.schema.json',
            'data-dir': '/x',
          }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
        });
        expect(raw.$schema).toBeUndefined();
        expect(raw['data-dir']).toBe('/x');
      },
    );

    it(
      'options.defaults applies before file and CLI layers',
      async () => {
        const path = join(
          dir,
          'config.json',
        );
        await writeFile(
          path,
          JSON.stringify({ logger: { level: 'warn' } }),
        );
        const raw = await loadConfigRaw({
          argv: [
            '--config',
            path,
          ],
          defaults: {
            'data-dir': '/opt/catode',
            logger: {
              level: 'debug',
              pretty: true,
            },
          },
        });
        expect(raw['data-dir']).toBe('/opt/catode');
        const logger = raw.logger as Record<string, unknown>;
        expect(logger.level).toBe('warn');
        expect(logger.pretty).toBe(true);
      },
    );
  },
);

describe(
  'deepMerge',
  () => {
    it(
      'merges plain objects recursively',
      () => {
        const result = deepMerge(
          {
            a: 1,
            nested: {
              x: 1,
              y: 2,
            },
          },
          {
            b: 2,
            nested: {
              y: 99,
              z: 3,
            },
          },
        );
        expect(result).toEqual({
          a: 1,
          b: 2,
          nested: {
            x: 1,
            y: 99,
            z: 3,
          },
        });
      },
    );

    it(
      'replaces arrays rather than concatenating',
      () => {
        const result = deepMerge<{ list: number[] }>(
          {
            list: [
              1,
              2,
            ],
          },
          { list: [3] },
        );
        expect(result.list).toEqual([3]);
      },
    );

    it(
      'later sources override earlier',
      () => {
        const result = deepMerge(
          { a: 1 },
          { a: 2 },
          { a: 3 },
        );
        expect(result).toEqual({ a: 3 });
      },
    );

    it(
      'skips undefined sources',
      () => {
        const result = deepMerge(
          { a: 1 },
          undefined,
          { b: 2 },
        );
        expect(result).toEqual({
          a: 1,
          b: 2,
        });
      },
    );

    it(
      'does not include keys with undefined values',
      () => {
        const result = deepMerge(
          { a: 1 },
          { a: undefined } as Record<string, unknown>,
        );
        expect(result).toEqual({ a: 1 });
      },
    );
  },
);
