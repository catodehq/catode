import {
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import { createLogger } from '@/core/logger';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import { Config } from './Config';

const silentLogger = createLogger({ level: 'silent' });

describe(
  'Config',
  () => {
    describe(
      'CoreConfig',
      () => {
        it(
          'materializes defaults when raw is empty',
          () => {
            const config = new Config({ raw: {} });
            expect(config.core()).toEqual({
              'data-dir': './data',
              labels: [],
              logger: {
                level: 'info',
                pretty: false,
              },
            });
          },
        );

        it(
          'accepts provided core values',
          () => {
            const config = new Config({
              raw: {
                'data-dir': '/srv/catode',
                logger: {
                  level: 'debug',
                  pretty: true,
                },
              },
            });
            expect(config.core()).toEqual({
              'data-dir': '/srv/catode',
              labels: [],
              logger: {
                level: 'debug',
                pretty: true,
              },
            });
          },
        );

        it(
          'accepts an optional instance name and omits it when absent',
          () => {
            const named = new Config({ raw: { name: 'kitchen-pi' } });
            expect(named.core().name).toBe('kitchen-pi');
            expect(new Config({ raw: {} }).core()).not.toHaveProperty('name');
          },
        );

        it(
          'takes labels, has none without them, and refuses one that is not a name',
          () => {
            expect(new Config({ raw: {} }).core().labels).toEqual([]);
            expect(new Config({
              raw: {
                labels: [
                  'lobby',
                  'floor-2',
                ],
              },
            }).core().labels).toEqual([
              'lobby',
              'floor-2',
            ]);
            expect(() => new Config({ raw: { labels: ['Floor 2'] } })).toThrow(/A label must be lower-case letters and digits/);
            expect(() => new Config({ raw: { labels: 'lobby' } })).toThrow(/labels/);
          },
        );

        it(
          'throws on wrong-typed core fields',
          () => {
            expect(() => new Config({
              raw: { 'data-dir': 42 },
            })).toThrow(/Invalid core config/);
          },
        );

        it(
          'throws on invalid log level',
          () => {
            expect(() => new Config({
              raw: { logger: { level: 'verbose' } },
            })).toThrow(/Invalid core config/);
          },
        );

        it(
          'plugin slices in raw are ignored when validating core',
          () => {
            const config = new Config({
              raw: { 'dev-http': { port: 5099 } },
            });
            expect(config.core()['data-dir']).toBe('./data');
          },
        );
      },
    );

    describe(
      'plugin schema registration',
      () => {
        it(
          'registered slice value is undefined until finalize()',
          () => {
            const config = new Config({
              raw: { 'my-plugin': { port: 1234 } },
            });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number() }),
            );
            expect(config.getPluginValue('my-plugin')).toBeUndefined();
          },
        );

        it(
          'finalize() populates the value',
          () => {
            const config = new Config({
              raw: { 'my-plugin': { port: 1234 } },
            });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number() }),
            );
            config.finalize(silentLogger);
            expect(config.getPluginValue('my-plugin')).toEqual({ port: 1234 });
          },
        );

        it(
          'materializes defaults from the schema',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({
                port: z.number().default(5099),
                host: z.string().default('127.0.0.1'),
              }),
            );
            config.finalize(silentLogger);
            expect(config.getPluginValue('my-plugin')).toEqual({
              port: 5099,
              host: '127.0.0.1',
            });
          },
        );

        it(
          'throws on wrong-typed value inside a known slice',
          () => {
            const config = new Config({
              raw: { 'my-plugin': { port: 'not-a-number' } },
            });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number() }),
            );
            expect(() => config.finalize(silentLogger)).toThrow(/Invalid config for 'my-plugin'/);
          },
        );

        it(
          'finalize is idempotent',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number().default(5099) }),
            );
            config.finalize(silentLogger);
            const firstValue = config.getPluginValue('my-plugin');
            config.finalize(silentLogger);
            expect(config.getPluginValue('my-plugin')).toBe(firstValue);
          },
        );

        it(
          'rejects re-registration with a different schema',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number() }),
            );
            expect(() => config.registerPluginSchema(
              'my-plugin',
              z.object({ host: z.string() }),
            ))
              .toThrow(/already registered with a different schema/);
          },
        );

        it(
          'allows re-registration with the same schema (idempotent)',
          () => {
            const config = new Config({ raw: {} });
            const schema = z.object({ port: z.number().default(5099) });
            config.registerPluginSchema(
              'my-plugin',
              schema,
            );
            config.registerPluginSchema(
              'my-plugin',
              schema,
            );
            config.finalize(silentLogger);
            expect(config.getPluginValue('my-plugin')).toEqual({ port: 5099 });
          },
        );
      },
    );

    describe(
      'options nothing reads',
      () => {
        it(
          'warns but does not throw',
          () => {
            const logger = fakeLogger();
            const config = new Config({
              raw: {
                'data-dir': './x',
                'unknown-plugin': { foo: 'bar' },
                'another-typo': {},
              },
            });
            config.registerPluginSchema(
              'real-plugin',
              z.object({ port: z.number().default(80) }),
            );
            config.finalize(logger);
            expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
              {
                unknownOptions: [
                  'unknown-plugin',
                  'another-typo',
                ],
              },
              'unknown config options; ignored',
            );
          },
        );

        it(
          'names an option that a section does not have, with its section, and still reads the section',
          () => {
            const logger = fakeLogger();
            const config = new Config({
              raw: {
                'data-dir': './x',
                logger: {
                  level: 'info',
                  levl: 'debug',
                },
                foo: {},
                'rest-api': {
                  prt: 8080,
                  host: '0.0.0.0',
                  tls: {
                    cert: './cert.pem',
                    kee: './key.pem',
                  },
                  labels: { anything: 'goes' },
                },
              },
            });
            config.registerPluginSchema(
              'rest-api',
              z.object({
                port: z.number().default(5040),
                host: z.string().default('127.0.0.1'),
                tls: z.object({ cert: z.string().optional() }).default({}),
                labels: z.record(
                  z.string(),
                  z.string(),
                ).default({}),
              }),
            );
            expect(config.unknownOptions()).toEqual([]);
            config.finalize(logger);
            const unknownOptions = [
              'foo',
              'logger.levl',
              'rest-api.prt',
              'rest-api.tls.kee',
            ];
            expect(config.unknownOptions()).toEqual(unknownOptions);
            expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
              { unknownOptions },
              'unknown config options; ignored',
            );
            expect(config.getPluginValue('rest-api')).toEqual({
              port: 5040,
              host: '0.0.0.0',
              tls: { cert: './cert.pem' },
              labels: { anything: 'goes' },
            });
          },
        );

        it(
          'data-dir, logger, and name are not flagged as unknown',
          () => {
            const logger = fakeLogger();
            const config = new Config({
              raw: {
                'data-dir': './x',
                logger: { level: 'info' },
                name: 'lobby-pi',
              },
            });
            config.finalize(logger);
            expect(logger.warn).not.toHaveBeenCalled();
          },
        );
      },
    );

    describe(
      'describeJsonSchema',
      () => {
        it(
          'includes core fields and registered plugin slices',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number().default(5099) }),
            );
            const schema = config.describeJsonSchema();
            expect(schema.type).toBe('object');
            const properties = schema.properties as Record<string, unknown>;
            expect(Object.keys(properties)).toContain('data-dir');
            expect(Object.keys(properties)).toContain('logger');
            expect(Object.keys(properties)).toContain('my-plugin');
          },
        );

        it(
          'top-level additionalProperties is false',
          () => {
            const config = new Config({ raw: {} });
            expect(config.describeJsonSchema().additionalProperties).toBe(false);
          },
        );

        it(
          'allows the $schema line an editor reads, as text',
          () => {
            const properties = new Config({ raw: {} }).describeJsonSchema().properties as Record<string, {
              type?: string;
            }>;
            expect(properties['$schema']?.type).toBe('string');
          },
        );

        it(
          'nested plugin objects also get additionalProperties: false',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({ port: z.number() }),
            );
            const schema = config.describeJsonSchema();
            const properties = schema.properties as Record<string, unknown>;
            const pluginSchema = properties['my-plugin'] as Record<string, unknown>;
            expect(pluginSchema.additionalProperties).toBe(false);
          },
        );

        it(
          'requires only the keys a config file has to contain, not those with a default',
          () => {
            const config = new Config({ raw: {} });
            config.registerPluginSchema(
              'my-plugin',
              z.object({
                host: z.string().default('127.0.0.1'),
                port: z.number(),
                nested: z.object({ retries: z.number().default(3) }).prefault({}),
              }),
            );
            const properties = config.describeJsonSchema().properties as Record<string, {
              required?: string[];
              properties: Record<string, { default?: unknown }>;
            }>;
            expect(properties['my-plugin']!.required).toEqual(['port']);
            expect(properties['my-plugin']!.properties.host!.default).toBe('127.0.0.1');
            expect(properties.logger!.required).toBeUndefined();
          },
        );
      },
    );
  },
);
