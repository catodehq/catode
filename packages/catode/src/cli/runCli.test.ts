import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Plugin } from '@/core/plugin';
import { isAppError } from '@/lib/errors';
import manifest from '../../package.json';
import { BUILTIN_TOOL_NAMES } from './builtinToolNames';
import {
  BUILTIN_TOOLS,
  runCli,
} from './runCli';
import type { Tool } from './types';

describe(
  'runCli',
  () => {
    let exitCodeBefore: typeof process.exitCode;
    let stderrSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      exitCodeBefore = process.exitCode;
      process.exitCode = undefined;
      stderrSpy = vi.spyOn(
        process.stderr,
        'write',
      ).mockImplementation(() => true);
    });

    afterEach(() => {
      process.exitCode = exitCodeBefore;
      stderrSpy.mockRestore();
    });

    it(
      'dispatches a plugin-contributed tool and yargs-parses the argv',
      async () => {
        const captured: {
          flagValue?: unknown;
          pluginCount?: number;
          rawArgv?: string[];
        } = {};
        const sub: Tool = {
          name: 'ping',
          description: 'pong',
          builder: (y) => y.option(
            'flag',
            { type: 'string' },
          ),
          async run(
            argv,
            ctx,
          ) {
            captured.flagValue = argv['flag'];
            captured.pluginCount = ctx.plugins.length;
            captured.rawArgv = ctx.argv;
            return 0;
          },
        };
        const plugin: Plugin = {
          name: 'pinger',
          tools: [sub],
        };

        await runCli({
          argv: [
            'ping',
            '--flag',
            'value',
          ],
          plugins: [plugin],
        });

        expect(captured.flagValue).toBe('value');
        expect(captured.pluginCount).toBe(1);
        expect(captured.rawArgv).toEqual([
          'ping',
          '--flag',
          'value',
        ]);
        expect(process.exitCode).toBe(0);
      },
    );

    it(
      'tells a tool which plugins are optional, none when the composer names none',
      async () => {
        const seen: (readonly string[])[] = [];
        const tool: Tool = {
          name: 'peek',
          description: 'records the optional plugins',
          async run(
            _argv,
            ctx,
          ) {
            seen.push(ctx.optionalPlugins);
          },
        };

        await runCli({
          argv: ['peek'],
          plugins: [{ name: 'extra' }],
          optionalPlugins: ['extra'],
          tools: [tool],
        });
        await runCli({
          argv: ['peek'],
          plugins: [],
          tools: [tool],
        });

        expect(seen).toEqual([
          ['extra'],
          [],
        ]);
      },
    );

    it(
      'dispatches an explicit tool passed alongside plugins',
      async () => {
        let ran = false;
        const sub: Tool = {
          name: 'spectest',
          description: 'check',
          async run() {
            ran = true;
            return 0;
          },
        };

        await runCli({
          argv: ['spectest'],
          plugins: [],
          tools: [sub],
        });

        expect(ran).toBe(true);
      },
    );

    it(
      'throws when a plugin and the explicit list register the same tool name',
      async () => {
        const sub = {
          name: 'overlap',
          description: 'x',
          async run() {},
        } satisfies Tool;
        const plugin: Plugin = {
          name: 'p',
          tools: [sub],
        };

        await expect(runCli({
          argv: ['overlap'],
          plugins: [plugin],
          tools: [sub],
        })).rejects.toSatisfy((error: unknown) => isAppError(error) && error.name === 'ToolConflictError');
      },
    );

    it(
      'throws when two plugins register the same tool name',
      async () => {
        const make = (pluginName: string): Plugin => ({
          name: pluginName,
          tools: [
            {
              name: 'shared',
              description: 'x',
              async run() {},
            },
          ],
        });

        await expect(runCli({
          argv: ['shared'],
          plugins: [
            make('a'),
            make('b'),
          ],
        })).rejects.toSatisfy((error: unknown) => isAppError(error) && error.name === 'ToolConflictError');
      },
    );

    it(
      'sets exitCode 1 via yargs strictCommands when an unknown command is given',
      async () => {
        const sub: Tool = {
          name: 'spectest',
          description: 'check',
          async run() {},
        };

        await runCli({
          argv: ['nonsense'],
          plugins: [],
          tools: [sub],
        });

        expect(process.exitCode).toBe(1);
        const written = stderrSpy.mock.calls.map((args: unknown[]) => String(args[0])).join('');
        expect(written).toMatch(/[Uu]nknown/);
      },
    );

    it(
      'sets exitCode 1 when no tool is specified (demandCommand kicks in)',
      async () => {
        await runCli({
          argv: [],
          plugins: [],
          tools: [
            {
              name: 'spectest',
              description: 'check',
              async run() {},
            },
          ],
        });

        expect(process.exitCode).toBe(1);
      },
    );

    it(
      'numeric return from tool overrides exit code',
      async () => {
        const sub: Tool = {
          name: 'failing',
          description: 'x',
          async run() {
            return 42;
          },
        };

        await runCli({
          argv: ['failing'],
          plugins: [],
          tools: [sub],
        });

        expect(process.exitCode).toBe(42);
      },
    );

    it(
      'void return from tool leaves exitCode unset',
      async () => {
        const sub: Tool = {
          name: 'quiet',
          description: 'x',
          async run() {},
        };

        await runCli({
          argv: ['quiet'],
          plugins: [],
          tools: [sub],
        });

        expect(process.exitCode).toBeUndefined();
      },
    );

    it(
      'buildApp in the context constructs an App without starting it',
      async () => {
        let started = false;
        let appDataDir: string | undefined;
        const sub: Tool = {
          name: 'inspect',
          description: 'x',
          async run(
            _argv,
            ctx,
          ) {
            const app = await ctx.buildApp({ configRaw: { 'data-dir': '/tmp/catode-runcli-test-XYZ' } });
            appDataDir = app.dataDir;
            const startSpy = vi.spyOn(
              app,
              'start',
            );
            started = startSpy.mock.calls.length > 0;
            return 0;
          },
        };

        await runCli({
          argv: ['inspect'],
          plugins: [],
          tools: [sub],
        });

        expect(started).toBe(false);
        expect(appDataDir).toBe('/tmp/catode-runcli-test-XYZ');
      },
    );

    it(
      'reserves exactly the built-in tool names for the plugin loader',
      () => {
        expect(BUILTIN_TOOLS.map((tool) => tool.name)).toEqual(BUILTIN_TOOL_NAMES);
      },
    );

    it(
      'throws when a plugin tries to shadow a built-in tool name',
      async () => {
        const plugin: Plugin = {
          name: 'sneaky',
          tools: [
            {
              name: 'doctor',
              description: 'my own doctor',
              async run() {},
            },
          ],
        };

        await expect(runCli({
          argv: ['doctor'],
          plugins: [plugin],
        })).rejects.toSatisfy((error: unknown) => isAppError(error)
          && error.name === 'ToolConflictError'
          && error.metadata?.['existing'] === 'built-in');
      },
    );

    it(
      'dispatches a nested sub-tool registered inside a parent tool builder',
      async () => {
        const captured: { name?: unknown } = {};
        const parent: Tool = {
          name: 'parent',
          description: 'has children',
          builder: (y) => y.command(
            'child <name>',
            'a nested sub-tool',
            (sub) => sub.positional(
              'name',
              {
                type: 'string',
                demandOption: true,
              },
            ),
            (argv) => {
              captured.name = argv['name'];
            },
          ).demandCommand(
            1,
            'Pick a sub-command',
          ),
        };

        await runCli({
          argv: [
            'parent',
            'child',
            'frobnitz',
          ],
          plugins: [],
          tools: [parent],
        });

        expect(captured.name).toBe('frobnitz');
      },
    );

    it(
      'prints the catode version for --version and runs no tool',
      async () => {
        const stdoutSpy = vi.spyOn(
          console,
          'log',
        ).mockImplementation(() => undefined);
        let ran = false;

        await runCli({
          argv: ['--version'],
          plugins: [],
          tools: [
            {
              name: 'probe',
              description: 'must not run',
              run() {
                ran = true;
                return Promise.resolve();
              },
            },
          ],
        });

        expect(stdoutSpy.mock.calls).toEqual([[manifest.version]]);
        expect(process.exitCode).toBeUndefined();
        expect(ran).toBe(false);
        stdoutSpy.mockRestore();
      },
    );

    describe(
      'a tool that declares a service',
      () => {
        let ran: string[];
        let daemon: Tool;

        beforeEach(() => {
          ran = [];
          daemon = {
            name: 'daemon',
            description: 'runs until stopped',
            service: { description: 'catode daemon' },
            builder: (y) => y.option(
              'flag',
              { type: 'string' },
            ),
            run() {
              ran.push('foreground');
              return Promise.resolve();
            },
          };
        });

        it(
          'still runs in the foreground when called bare',
          async () => {
            await runCli({
              argv: ['daemon'],
              plugins: [],
              tools: [daemon],
            });

            expect(ran).toEqual(['foreground']);
            expect(process.exitCode).toBeUndefined();
          },
        );

        it(
          'gets service sub-commands that do not run the tool itself',
          async () => {
            for (const verb of [
              'install',
              'uninstall',
              'start',
              'stop',
              'restart',
              'status',
              'logs',
            ]) {
              process.exitCode = undefined;
              stderrSpy.mockClear();

              await runCli({
                argv: [
                  'daemon',
                  verb,
                ],
                plugins: [],
                tools: [daemon],
              });

              // No CATODE_HOME under vitest: every verb gets as far as the installation check and stops there.
              expect(process.exitCode).toBe(1);
              expect(stderrSpy.mock.calls.flat().join('')).toContain('needs a catode installation made by the installer');
            }
            expect(ran).toEqual([]);
          },
        );

        it(
          'rejects an unknown sub-command instead of starting the tool',
          async () => {
            await runCli({
              argv: [
                'daemon',
                'instal',
              ],
              plugins: [],
              tools: [daemon],
            });

            expect(process.exitCode).toBe(1);
            expect(ran).toEqual([]);
          },
        );

        it(
          'is what the built-in gateway declares, and tools without it get no sub-commands',
          async () => {
            expect(BUILTIN_TOOLS.filter((tool) => tool.service !== undefined).map((tool) => tool.name))
              .toEqual(['gateway']);

            const plain: Tool = {
              name: 'plain',
              description: 'no service',
              run() {
                ran.push('plain');
                return Promise.resolve();
              },
            };
            await runCli({
              argv: [
                'plain',
                'install',
              ],
              plugins: [],
              tools: [plain],
            });

            expect(process.exitCode).toBe(1);
            expect(ran).toEqual([]);
          },
        );

        it(
          'lists every tool of the invocation in the context',
          async () => {
            let names: string[] = [];
            const probe: Tool = {
              name: 'probe',
              description: 'reads the context',
              run(
                _argv,
                ctx,
              ) {
                names = ctx.tools.map((tool) => tool.name);
                return Promise.resolve();
              },
            };

            await runCli({
              argv: ['probe'],
              plugins: [
                {
                  name: 'owner',
                  tools: [daemon],
                },
              ],
              tools: [probe],
            });

            expect(names).toEqual([
              ...BUILTIN_TOOL_NAMES,
              'daemon',
              'probe',
            ]);
          },
        );
      },
    );
  },
);
