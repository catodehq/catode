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
import { writeLeftOutPlugins } from '@/core/plugin';
import type { Plugin } from '@/core/plugin';
import {
  renderUnit,
  unitName,
} from '@/core/service';
import type {
  CommandResult,
  ServiceHost,
} from '@/core/service';
import { createApp } from '@/createApp';
import {
  formatDoctor,
  runDoctor,
} from './DoctorTool';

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
      'warns about a plugin the last gateway start left out, and not about one that is gone since',
      async () => {
        await writeLeftOutPlugins(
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
        expect(result.checks.filter((check) => check.name.startsWith('left-out:'))).toEqual([
          {
            name: 'left-out:boom',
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
        const source = join(
          dataDir,
          'source',
        );
        await mkdir(source);
        await writeFile(
          join(
            source,
            'package.json',
          ),
          JSON.stringify({
            name: 'catode-plugin-boom',
            version: '1.2.3',
            type: 'module',
            main: 'index.js',
            peerDependencies: { '@catode/catode': '*' },
          }),
        );
        await writeFile(
          join(
            source,
            'index.js',
          ),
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
        await writeLeftOutPlugins(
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

        expect(result.checks.find((check) => check.name === 'left-out:boom')?.message)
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
          const answer = (stdout: string): Promise<CommandResult> => Promise.resolve({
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
