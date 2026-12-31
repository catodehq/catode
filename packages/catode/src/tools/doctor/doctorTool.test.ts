import {
  chmod,
  mkdir,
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
  vi,
} from 'vitest';
import { z } from 'zod';
import type {
  Tool,
  ToolContext,
} from '@/cli';
import {
  installPlugin,
  loadInstalledPlugins,
  resolvePluginsDir,
} from '@/core/installedPlugins';
import { writeRegistry } from '@/core/installedPlugins/registry';
import { createLogger } from '@/core/logger';
import { recordPluginStartFailures } from '@/core/plugin';
import type {
  Plugin,
  PluginCheck,
  PluginCheckContext,
  PluginCheckResult,
} from '@/core/plugin';
import {
  renderUnit,
  unitName,
} from '@/core/service';
import type {
  ProgramResult,
  ServiceHost,
} from '@/core/service';
import { createApp } from '@/createApp';
import { createError } from '@/lib/errors';
import { writePackage } from '@/test-fixtures/pluginPackage';
import {
  doctorTool,
  formatDoctor,
  runDoctor,
} from './doctorTool';
import type { DoctorCheck } from './doctorTool';
import { runPluginChecks } from './pluginChecks';

const silentLogger = createLogger({ level: 'silent' });

const buildCtx = (
  plugins: Plugin[],
  configRaw: Record<string, unknown>,
): ToolContext => ({
  plugins,
  optionalPlugins: [],
  tools: plugins.flatMap((plugin) => plugin.tools ?? []),
  argv: [],
  buildApp: (overrides) => createApp({
    plugins,
    configRaw,
    logger: silentLogger,
    ...overrides,
  }),
});

describe(
  'runDoctor',
  () => {
    let dataDir: string;

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-doctor-',
      ));
    });

    afterEach(async () => {
      // Make sure we can clean up even if a test chmod'd the dir.
      await chmod(
        dataDir,
        0o700,
      ).catch(() => undefined);
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'passes all checks for a healthy core config + plugin set',
      async () => {
        const fooPlugin: Plugin = {
          name: 'foo',
          configSchema: z.object({ enabled: z.boolean().default(true) }),
        };
        const barPlugin: Plugin = { name: 'bar' };

        const result = await runDoctor(buildCtx(
          [
            fooPlugin,
            barPlugin,
          ],
          { 'data-dir': dataDir },
        ));

        expect(result.exitCode).toBe(0);
        const byName = Object.fromEntries(result.checks.map((c) => [
          c.name,
          c,
        ]));
        expect(byName['core-config']?.status).toBe('pass');
        expect(byName['plugin-config']?.status).toBe('pass');
        expect(byName['data-dir']?.status).toBe('pass');
        expect(byName['plugin:foo']?.status).toBe('info');
        expect(byName['plugin:foo']?.message).toContain('config');
        expect(byName['plugin:bar']?.message).toBe('—');
      },
    );

    it(
      'warns of each option in the config that nothing reads, and still exits 0',
      async () => {
        const fooPlugin: Plugin = {
          name: 'foo',
          configSchema: z.object({ port: z.number().default(8080) }),
        };

        const result = await runDoctor(buildCtx(
          [fooPlugin],
          {
            'data-dir': dataDir,
            foo: { prt: 9090 },
            bar: {},
          },
        ));

        expect(result.exitCode).toBe(0);
        expect(result.checks.filter((check) => check.name.startsWith('config-option:'))).toEqual([
          {
            name: 'config-option:bar',
            status: 'warn',
            message: expect.stringContaining('\'bar\'') as string,
          },
          {
            name: 'config-option:foo.prt',
            status: 'warn',
            message: expect.stringContaining('\'foo.prt\'') as string,
          },
        ]);
      },
    );

    it(
      'warns about a plugin the last gateway start left out, and not about one that is gone since',
      async () => {
        await recordPluginStartFailures(
          dataDir,
          [
            {
              plugin: 'boom',
              phase: 'onStart',
              message: 'start exploded',
              time: '2026-12-26T00:00:00.000Z',
            },
            {
              plugin: 'removed-since',
              phase: 'onRegister',
              message: 'register exploded',
              time: '2026-12-26T00:00:00.000Z',
            },
          ],
        );

        const result = await runDoctor(buildCtx(
          [{ name: 'boom' }],
          { 'data-dir': dataDir },
        ));

        expect(result.exitCode).toBe(0);
        expect(result.checks.filter((check) => check.name.startsWith('start-failure:'))).toEqual([
          {
            name: 'start-failure:boom',
            status: 'warn',
            message: 'Plugin \'boom\' was left out at the last gateway start (onStart): start exploded',
          },
        ]);
        expect(formatDoctor(result)).toContain('⚠ Plugin \'boom\' was left out at the last gateway start (onStart): start exploded');
      },
    );

    it(
      'names the installed package of a plugin the last gateway start left out',
      async () => {
        const source = await writePackage(
          join(
            dataDir,
            'source',
          ),
          'catode-plugin-boom',
          'export const plugin = { name: \'boom\' };',
        );
        const argv = [
          '--data-dir',
          dataDir,
        ];
        await installPlugin(
          await resolvePluginsDir(argv),
          source,
        );
        await recordPluginStartFailures(
          dataDir,
          [
            {
              plugin: 'boom',
              phase: 'onStart',
              message: 'start exploded',
              time: '2026-12-26T00:00:00.000Z',
            },
          ],
        );

        const result = await runDoctor(buildCtx(
          (await loadInstalledPlugins({ argv })).plugins,
          { 'data-dir': dataDir },
        ));

        expect(result.checks.find((check) => check.name === 'start-failure:boom')?.message)
          .toBe('Plugin \'boom\' (installed package catode-plugin-boom) was left out at the last gateway start (onStart): start exploded');
      },
      60_000,
    );

    it(
      'warns about an installed plugin that is enabled but does not load',
      async () => {
        await writeRegistry(
          join(
            dataDir,
            'plugins',
          ),
          {
            'catode-plugin-ghost': {
              spec: 'catode-plugin-ghost',
              enabled: true,
            },
            'catode-plugin-off': {
              spec: 'catode-plugin-off',
              enabled: false,
            },
          },
        );

        const result = await runDoctor(buildCtx(
          [],
          { 'data-dir': dataDir },
        ));

        expect(result.exitCode).toBe(0);
        const installed = result.checks.filter((check) => check.name.startsWith('installed:'));
        expect(installed.map((check) => check.name)).toEqual(['installed:catode-plugin-ghost']);
        expect(installed[0]?.status).toBe('warn');
        expect(formatDoctor(result)).toContain('catode-plugin-ghost is enabled but does not load');
      },
    );

    it(
      'reports failing core config and short-circuits remaining checks',
      async () => {
        const result = await runDoctor(buildCtx(
          [],
          { 'data-dir': 42 },
        ));

        expect(result.exitCode).toBe(1);
        expect(result.checks).toHaveLength(1);
        expect(result.checks[0]?.name).toBe('core-config');
        expect(result.checks[0]?.status).toBe('fail');
      },
    );

    it(
      'reports failing plugin slice with the bad plugin named in the message',
      async () => {
        const badPlugin: Plugin = {
          name: 'bad',
          configSchema: z.object({ port: z.number().int() }),
        };

        const result = await runDoctor(buildCtx(
          [badPlugin],
          {
            'data-dir': dataDir,
            bad: { port: 'not-a-number' },
          },
        ));

        expect(result.exitCode).toBe(1);
        const pluginConfig = result.checks.find((c) => c.name === 'plugin-config');
        expect(pluginConfig?.status).toBe('fail');
        expect(pluginConfig?.message).toContain('bad');
        // dataDir + plugin listing should still appear (no short-circuit)
        expect(result.checks.find((c) => c.name === 'data-dir')?.status).toBe('pass');
        expect(result.checks.find((c) => c.name === 'plugin:bad')?.status).toBe('info');
      },
    );

    it(
      'counts a plugin\'s tools in the info line',
      async () => {
        const sub: Tool = {
          name: 'foo:check',
          description: 'x',
          async run() {},
        };
        const plugin: Plugin = {
          name: 'foo',
          tools: [
            sub,
            {
              ...sub,
              name: 'foo:other',
            },
          ],
        };

        const result = await runDoctor(buildCtx(
          [plugin],
          { 'data-dir': dataDir },
        ));

        const info = result.checks.find((c) => c.name === 'plugin:foo');
        expect(info?.message).toContain('2 tools');
      },
    );

    const restApiStub: Plugin = {
      name: 'rest-api',
      configSchema: z.object({
        host: z.string().default('127.0.0.1'),
        enabled: z.boolean().optional(),
        trustProxy: z.array(z.string()).default([]),
      }),
    };
    const authStub: Plugin = {
      name: 'auth',
      configSchema: z.object({
        enabled: z.boolean().default(false),
        trustedNetworks: z
          .object({
            admin: z.array(z.string()).default([]),
            operator: z.array(z.string()).default([]),
            viewer: z.array(z.string()).default([]),
          })
          .prefault({}),
      }),
    };

    it(
      'warns (does not fail) when a transport is bound non-loopback with auth disabled',
      async () => {
        const result = await runDoctor(buildCtx(
          [
            restApiStub,
            authStub,
          ],
          {
            'data-dir': dataDir,
            'rest-api': { host: '0.0.0.0' },
          },
        ));

        expect(result.exitCode).toBe(0); // a warning, not a failure
        const warn = result.checks.find((c) => c.name === 'security:rest-api');
        expect(warn?.status).toBe('warn');
        expect(warn?.message).toContain('0.0.0.0');
      },
    );

    it(
      'no security warning when auth is enabled or the host is loopback',
      async () => {
        const withAuth = await runDoctor(buildCtx(
          [
            restApiStub,
            authStub,
          ],
          {
            'data-dir': dataDir,
            'rest-api': { host: '0.0.0.0' },
            auth: { enabled: true },
          },
        ));
        expect(withAuth.checks.find((c) => c.name === 'security:rest-api')).toBeUndefined();

        const loopback = await runDoctor(buildCtx(
          [
            restApiStub,
            authStub,
          ],
          {
            'data-dir': dataDir,
            'rest-api': { host: '127.0.0.1' },
          },
        ));
        expect(loopback.checks.find((c) => c.name === 'security:rest-api')).toBeUndefined();
      },
    );

    it(
      'fails when trustProxy overlaps auth.trustedNetworks (escalation vector)',
      async () => {
        const result = await runDoctor(buildCtx(
          [
            restApiStub,
            authStub,
          ],
          {
            'data-dir': dataDir,
            auth: { trustedNetworks: { admin: ['10.0.0.5/32'] } },
            'rest-api': { trustProxy: ['10.0.0.0/8'] },
          },
        ));

        expect(result.exitCode).toBe(1);
        const fail = result.checks.find((c) => c.name === 'security:trust-proxy');
        expect(fail?.status).toBe('fail');
        expect(fail?.message).toContain('overlaps');
      },
    );

    describe(
      'installed services',
      () => {
        const serviceHost = async (lingering: boolean): Promise<ServiceHost> => {
          const home = join(
            dataDir,
            'home',
          );
          const unitDir = join(
            dataDir,
            'units',
          );
          await mkdir(
            unitDir,
            { recursive: true },
          );
          for (const tool of [
            'gateway',
            'webui',
          ]) {
            await writeFile(
              join(
                unitDir,
                unitName(tool),
              ),
              renderUnit({
                home,
                tool,
                description: tool,
              }),
            );
          }
          const answer = (stdout: string): Promise<ProgramResult> => Promise.resolve({
            code: 0,
            stdout,
            stderr: '',
          });
          return {
            home,
            unitDir,
            user: 'sign',
            settleMs: 0,
            systemd: {
              systemctl: () => answer(''),
              loginctl: () => answer(lingering ? 'yes\n' : 'no\n'),
              journalctl: () => Promise.resolve(0),
            },
          };
        };
        const ctxWith = (tools: Tool[]): ToolContext => ({
          ...buildCtx(
            [],
            { 'data-dir': dataDir },
          ),
          tools,
        });
        const gateway: Tool = {
          name: 'gateway',
          description: 'runs',
          service: { description: 'gateway' },
        };

        it(
          'warns about a service whose tool is gone and about lingering being off',
          async () => {
            const result = await runDoctor(
              ctxWith([gateway]),
              { serviceHost: await serviceHost(false) },
            );

            expect(result.exitCode).toBe(0);
            expect(result.checks.find((c) => c.name === 'service:gateway')).toBeUndefined();
            expect(result.checks.find((c) => c.name === 'service:webui')).toMatchObject({
              status: 'warn',
              message: expect.stringContaining('systemctl --user disable --now catode-webui.service') as string,
            });
            expect(result.checks.find((c) => c.name === 'service:lingering')).toMatchObject({
              status: 'warn',
              message: expect.stringContaining('sudo loginctl enable-linger sign') as string,
            });
          },
        );

        it(
          'says nothing when every service has its tool and lingering is on',
          async () => {
            const result = await runDoctor(
              ctxWith([
                gateway,
                {
                  name: 'webui',
                  description: 'serves',
                  service: { description: 'web UI' },
                },
              ]),
              { serviceHost: await serviceHost(true) },
            );

            expect(result.checks.filter((c) => c.name.startsWith('service'))).toEqual([]);
          },
        );

        it(
          'reports the npm settings file of the installation',
          async () => {
            const host = await serviceHost(true);
            await mkdir(
              host.home,
              { recursive: true },
            );
            const npmrc = join(
              host.home,
              'npmrc',
            );
            await writeFile(
              npmrc,
              '',
              { mode: 0o600 },
            );

            const result = await runDoctor(
              ctxWith([gateway]),
              {
                serviceHost: host,
                accountNpmrc: join(
                  dataDir,
                  'no-such-npmrc',
                ),
              },
            );

            expect(result.checks.find((c) => c.name === 'npm-settings')).toEqual({
              name: 'npm-settings',
              status: 'pass',
              message: `npm reads its settings from ${npmrc}`,
            });
          },
        );
      },
    );

    describe(
      'plugin checks',
      () => {
        const pluginChecks = (result: { checks: { name: string }[] }): unknown[] => result.checks
          .filter((check) => check.name.startsWith('check:'));

        it(
          'reports each check of each plugin in plugin order, from a synchronous and an asynchronous run',
          async () => {
            const first: Plugin = {
              name: 'first',
              checks: [
                {
                  name: 'sync-ok',
                  run: () => ({ status: 'pass' }),
                },
                {
                  name: 'async-warn',
                  run: async () => {
                    await new Promise((resolve) => setTimeout(
                      resolve,
                      5,
                    ));
                    return {
                      status: 'warn',
                      message: 'certificate expires in 3 days',
                    };
                  },
                },
              ],
            };
            const second: Plugin = {
              name: 'second',
              checks: [
                {
                  name: 'server',
                  run: () => Promise.resolve({
                    status: 'fail',
                    message: 'no answer from 10.0.0.9',
                  }),
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [
                first,
                second,
              ],
              { 'data-dir': dataDir },
            ));

            expect(pluginChecks(result)).toEqual([
              {
                name: 'check:first:sync-ok',
                status: 'pass',
                message: '',
                pluginCheck: {
                  plugin: 'first',
                  check: 'sync-ok',
                },
              },
              {
                name: 'check:first:async-warn',
                status: 'warn',
                message: 'certificate expires in 3 days',
                pluginCheck: {
                  plugin: 'first',
                  check: 'async-warn',
                },
              },
              {
                name: 'check:second:server',
                status: 'fail',
                message: 'no answer from 10.0.0.9',
                pluginCheck: {
                  plugin: 'second',
                  check: 'server',
                },
              },
            ]);
            expect(result.exitCode).toBe(1);
            expect(result.checks.find((check) => check.name === 'plugin:first')?.message).toBe('2 checks');
            expect(result.checks.find((check) => check.name === 'plugin:second')?.message).toBe('1 check');
          },
        );

        it(
          'exits 0 when checks pass or warn',
          async () => {
            const plugin: Plugin = {
              name: 'calm',
              checks: [
                {
                  name: 'fine',
                  run: () => ({ status: 'pass' }),
                },
                {
                  name: 'soon',
                  run: () => ({
                    status: 'warn',
                    message: 'disk 91 % full',
                  }),
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [plugin],
              { 'data-dir': dataDir },
            ));

            expect(result.exitCode).toBe(0);
            expect(pluginChecks(result)).toHaveLength(2);
          },
        );

        it(
          'reports a check that throws as failed, with the message without its component prefix',
          async () => {
            const plugin: Plugin = {
              name: 'thrower',
              checks: [
                {
                  name: 'sync',
                  run: () => {
                    throw createError({
                      name: 'CertUnreadableError',
                      component: 'plugin:thrower',
                      message: 'cert.pem is not a certificate',
                    });
                  },
                },
                {
                  name: 'async',
                  run: () => Promise.reject(new TypeError('fetch failed')),
                },
                {
                  name: 'after',
                  run: () => ({ status: 'pass' }),
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [plugin],
              { 'data-dir': dataDir },
            ));

            expect(pluginChecks(result)).toEqual([
              {
                name: 'check:thrower:sync',
                status: 'fail',
                message: 'cert.pem is not a certificate',
                pluginCheck: {
                  plugin: 'thrower',
                  check: 'sync',
                },
              },
              {
                name: 'check:thrower:async',
                status: 'fail',
                message: 'fetch failed',
                pluginCheck: {
                  plugin: 'thrower',
                  check: 'async',
                },
              },
              {
                name: 'check:thrower:after',
                status: 'pass',
                message: '',
                pluginCheck: {
                  plugin: 'thrower',
                  check: 'after',
                },
              },
            ]);
            expect(result.exitCode).toBe(1);
          },
        );

        it(
          'reports a check that does not finish in time as failed and still reports the others',
          async () => {
            const plugin: Plugin = {
              name: 'slow',
              checks: [
                {
                  name: 'never',
                  run: () => new Promise<never>(() => undefined),
                },
                {
                  name: 'quick',
                  run: () => ({ status: 'pass' }),
                },
              ],
            };
            const app = await buildCtx(
              [plugin],
              { 'data-dir': dataDir },
            ).buildApp();
            app.config.finalize(app.logger);

            const reported = await runPluginChecks(
              [plugin],
              app,
              20,
            );

            expect(reported).toMatchObject([
              {
                name: 'check:slow:never',
                status: 'fail',
                message: 'did not finish within 0.02 s',
              },
              {
                name: 'check:slow:quick',
                status: 'pass',
                message: '',
              },
            ]);
          },
        );

        it(
          'reports a check that returns something other than a result as failed',
          async () => {
            const invalid = (value: unknown): PluginCheck['run'] => () => value as PluginCheckResult;
            const plugin: Plugin = {
              name: 'sloppy',
              checks: [
                {
                  name: 'nothing',
                  run: invalid(undefined),
                },
                {
                  name: 'bare-string',
                  run: invalid('pass'),
                },
                {
                  name: 'unknown-status',
                  run: invalid({ status: 'great' }),
                },
                {
                  name: 'message-not-text',
                  run: invalid({
                    status: 'pass',
                    message: 42,
                  }),
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [plugin],
              { 'data-dir': dataDir },
            ));

            const reported = pluginChecks(result) as DoctorCheck[];
            expect(reported.map((check) => check.status)).toEqual([
              'fail',
              'fail',
              'fail',
              'fail',
            ]);
            for (const check of reported) {
              expect(check.message).toContain('did not return a check result');
            }
            expect(reported[2]?.message).toContain('status:');
            expect(reported[3]?.message).toContain('message:');
            expect(result.exitCode).toBe(1);
          },
        );

        it(
          'hands a check its validated config, the data directory and the device name',
          async () => {
            type Config = { port: number;
              host: string; };
            let seen: PluginCheckContext<Config> | undefined;
            const plugin: Plugin<Config> = {
              name: 'typed',
              configSchema: z.object({
                port: z.number().default(8080),
                host: z.string(),
              }),
              checks: [
                {
                  name: 'config',
                  run: (context) => {
                    seen = context;
                    return {
                      status: 'pass',
                      message: `${context.config.host}:${String(context.config.port)}`,
                    };
                  },
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [plugin],
              {
                'data-dir': dataDir,
                name: 'lobby',
                typed: { host: 'example.test' },
              },
            ));

            expect(seen).toMatchObject({
              config: {
                port: 8080,
                host: 'example.test',
              },
              dataDir,
              deviceName: 'lobby',
            });
            expect(seen?.logger.bindings()).toEqual({ plugin: 'typed' });
            expect(pluginChecks(result)).toEqual([
              {
                name: 'check:typed:config',
                status: 'pass',
                message: 'example.test:8080',
                pluginCheck: {
                  plugin: 'typed',
                  check: 'config',
                },
              },
            ]);
          },
        );

        it(
          'runs no check when a plugin config is not valid',
          async () => {
            const run = vi.fn(() => ({ status: 'pass' as const }));
            const broken: Plugin = {
              name: 'broken',
              configSchema: z.object({ port: z.number() }),
              checks: [
                {
                  name: 'port',
                  run,
                },
              ],
            };
            const valid: Plugin = {
              name: 'valid',
              checks: [
                {
                  name: 'other',
                  run,
                },
              ],
            };

            const result = await runDoctor(buildCtx(
              [
                broken,
                valid,
              ],
              {
                'data-dir': dataDir,
                broken: { port: 'eighty' },
              },
            ));

            expect(run).not.toHaveBeenCalled();
            expect(pluginChecks(result)).toEqual([]);
            expect(result.checks.find((check) => check.name === 'plugin-config')?.status).toBe('fail');
            expect(result.exitCode).toBe(1);
          },
        );
      },
    );
  },
);

describe(
  'formatDoctor',
  () => {
    it(
      'renders system checks then a plugin block with column-aligned names',
      () => {
        const out = formatDoctor({
          exitCode: 0,
          checks: [
            {
              name: 'core-config',
              status: 'pass',
              message: 'Core config valid',
            },
            {
              name: 'plugin:foo',
              status: 'info',
              message: 'config',
            },
            {
              name: 'plugin:longer-name',
              status: 'info',
              message: '—',
            },
          ],
        });

        const lines = out.split('\n');
        expect(lines[0]).toBe('✓ Core config valid');
        expect(lines[1]).toBe('');
        expect(lines[2]).toBe('Registered plugins (2):');
        expect(lines[3]).toBe('  · foo          config');
        expect(lines[4]).toBe('  · longer-name  —');
      },
    );

    it(
      'renders plugin checks in their own block between the system checks and the plugin list',
      () => {
        const out = formatDoctor({
          exitCode: 1,
          checks: [
            {
              name: 'core-config',
              status: 'pass',
              message: 'Core config valid',
            },
            {
              name: 'check:host-info:gather',
              status: 'pass',
              message: 'host info gathered',
              pluginCheck: {
                plugin: 'host-info',
                check: 'gather',
              },
            },
            {
              name: 'check:mqtt:tls-files',
              status: 'fail',
              message: 'Failed to read TLS ca file at \'/etc/ca.pem\'',
              pluginCheck: {
                plugin: 'mqtt',
                check: 'tls-files',
              },
            },
            {
              name: 'check:mqtt:quiet',
              status: 'warn',
              message: '',
              pluginCheck: {
                plugin: 'mqtt',
                check: 'quiet',
              },
            },
            {
              name: 'plugin:mqtt',
              status: 'info',
              message: 'config, 2 checks',
            },
          ],
        });

        expect(out.split('\n')).toEqual([
          '✓ Core config valid',
          '',
          'Plugin checks (3):',
          '  ✓ host-info  gather     host info gathered',
          '  ✖ mqtt       tls-files  Failed to read TLS ca file at \'/etc/ca.pem\'',
          '  ⚠ mqtt       quiet',
          '',
          'Registered plugins (1):',
          '  · mqtt  config, 2 checks',
        ]);
      },
    );

    it(
      'omits the plugin block when there are no plugin checks',
      () => {
        const out = formatDoctor({
          exitCode: 0,
          checks: [
            {
              name: 'core-config',
              status: 'pass',
              message: 'ok',
            },
          ],
        });

        expect(out).toBe('✓ ok');
      },
    );

    it(
      'uses the failure glyph for a failing check',
      () => {
        const out = formatDoctor({
          exitCode: 1,
          checks: [
            {
              name: 'core-config',
              status: 'fail',
              message: 'bad',
            },
          ],
        });

        expect(out).toBe('✖ bad');
      },
    );

    it(
      'uses the warn glyph for a warning check',
      () => {
        const out = formatDoctor({
          exitCode: 0,
          checks: [
            {
              name: 'security:rest-api',
              status: 'warn',
              message: 'open',
            },
          ],
        });

        expect(out).toBe('⚠ open');
      },
    );
  },
);

describe(
  'doctorTool',
  () => {
    let dataDir: string;

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-doctor-tool-',
      ));
    });

    afterEach(async () => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'arms an exit after the report, so that nothing a check left running keeps the process alive',
      async () => {
        vi.useFakeTimers({
          toFake: [
            'setTimeout',
            'clearTimeout',
          ],
        });
        const exit = vi.spyOn(
          process,
          'exit',
        ).mockImplementation(() => undefined as never);
        const written: string[] = [];
        vi.spyOn(
          process.stdout,
          'write',
        ).mockImplementation((chunk) => {
          written.push(String(chunk));
          return true;
        });

        const exitCode = await doctorTool.run?.(
          {
            _: [],
            $0: 'catode',
          },
          buildCtx(
            [],
            { 'data-dir': dataDir },
          ),
        );

        expect(exitCode).toBe(0);
        expect(written.join('')).toContain('✓ Core config valid');
        expect(exit).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(1);
        vi.runAllTimers();
        expect(exit).toHaveBeenCalledOnce();
      },
    );
  },
);
