import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { hostControlConfigSchema } from './configSchema';
import { hostControlPlugin } from './hostControlPlugin';
import { runShellCommand } from './runShellCommand';

describe(
  'host-control',
  () => {
    let harness: TestHarness;

    const start = async (config: Record<string, unknown>): Promise<void> => {
      harness = await createTestHarness({
        prefix: 'catode-host-control-',
        plugins: [hostControlPlugin],
        configRaw: { 'host-control': config },
      });
      const manager = new PluginManager(harness.managerContext);
      manager.register(hostControlPlugin);
      await manager.startAll();
    };

    const commandNames = (): string[] => harness.commands
      .getDefinitions()
      .map((command) => command.name)
      .filter((name) => name.startsWith('host-control:'));

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'registers no command when nothing is configured',
      async () => {
        await start({});
        expect(commandNames()).toEqual([]);
        await expect(harness.commands.execute(cmd(
          'host-control:reboot',
          {},
        ))).rejects.toMatchObject({ name: 'UnknownCommandError' });
      },
    );

    it(
      'registers only the commands that have a shell command',
      async () => {
        await start({
          reboot: 'true',
          'restart-application': 'true',
        });
        expect(commandNames()).toEqual([
          'host-control:reboot',
          'host-control:restart-application',
        ]);
      },
    );

    it(
      'runs the configured shell command through a shell',
      async () => {
        const harnessForDir = await createTestHarness({ prefix: 'catode-host-control-dir-' });
        const marker = join(
          harnessForDir.dataDir,
          'marker',
        );
        try {
          await start({ shutdown: `echo down > '${marker}' && echo again >> '${marker}'` });
          await harness.commands.execute(cmd(
            'host-control:shutdown',
            {},
          ));
          expect(await readFile(
            marker,
            'utf8',
          )).toBe('down\nagain\n');
        } finally {
          await harnessForDir.cleanup();
        }
      },
    );

    it(
      'fails with the exit code and what the shell command wrote to stderr',
      async () => {
        await start({ reboot: 'echo "a password is required" >&2; exit 3' });
        await expect(harness.commands.execute(cmd(
          'host-control:reboot',
          {},
        ))).rejects.toMatchObject({
          name: 'HostControlCommandFailedError',
          component: 'plugin:host-control',
          message: '[plugin:host-control] The shell command for \'reboot\' failed: exit code 3: a password is required',
          metadata: { action: 'reboot' },
        });
      },
    );

    it(
      'can be run by an operator, so a cron entry or a script can run it',
      async () => {
        await start({ reboot: 'true' });
        expect(harness.commands.getRequiredRole('host-control:reboot')).toBe('operator');
      },
    );
  },
);

describe(
  'runShellCommand',
  () => {
    it(
      'succeeds when the shell command exits with 0',
      async () => {
        expect(await runShellCommand(
          'true',
          5_000,
        )).toEqual({ ok: true });
      },
    );

    it(
      'reports the exit code alone when the shell command wrote nothing to stderr',
      async () => {
        expect(await runShellCommand(
          'exit 7',
          5_000,
        )).toEqual({
          ok: false,
          reason: 'exit code 7',
        });
      },
    );

    it(
      'stops a shell command that does not finish in time',
      async () => {
        const started = Date.now();
        expect(await runShellCommand(
          'sleep 30',
          200,
        )).toEqual({
          ok: false,
          reason: 'it did not finish within 0.2 s',
        });
        expect(Date.now() - started).toBeLessThan(5_000);
      },
    );

    it(
      'gives the shell command no terminal to ask on',
      async () => {
        expect(await runShellCommand(
          'test -t 0',
          5_000,
        )).toEqual({
          ok: false,
          reason: 'exit code 1',
        });
      },
    );
  },
);

describe(
  'host-control config',
  () => {
    it(
      'is empty by default',
      () => {
        expect(hostControlConfigSchema.parse({})).toEqual({});
      },
    );

    it(
      'refuses an empty shell command',
      () => {
        expect(hostControlConfigSchema.safeParse({ reboot: '' }).success).toBe(false);
      },
    );
  },
);
