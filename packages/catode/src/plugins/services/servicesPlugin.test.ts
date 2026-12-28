import {
  mkdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import {
  renderUnit,
  unitName,
} from '@/core/service';
import type {
  ProgramResult,
  ServiceHost,
} from '@/core/service';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import {
  registerServiceCommands,
  servicesPlugin,
} from './servicesPlugin';

const answer = (code: number): ProgramResult => ({
  code,
  stdout: '',
  stderr: '',
});

describe(
  'services:restart',
  () => {
    let harness: TestHarness;
    let host: ServiceHost;
    let active: Set<string>;
    let neverComesBack: Set<string>;
    let restarts: string[];

    const installUnit = async (
      tool: string,
      home = host.home,
    ): Promise<void> => {
      await writeFile(
        join(
          host.unitDir,
          unitName(tool),
        ),
        renderUnit({
          tool,
          description: `catode ${tool}`,
          home,
        }),
      );
    };

    const restart = (args: { service?: string } = {}) => harness.commands.execute(cmd(
      'services:restart',
      args,
    ));

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-services-' });
      active = new Set();
      neverComesBack = new Set();
      restarts = [];
      host = {
        home: join(
          harness.dataDir,
          'home',
        ),
        unitDir: join(
          harness.dataDir,
          'units',
        ),
        user: 'sign',
        settleMs: 0,
        systemd: {
          systemctl: (args) => {
            const verb = args[0];
            const unit = args.at(-1) ?? '';
            if (verb === 'is-active') {
              return Promise.resolve(answer(active.has(unit) ? 0 : 1));
            }
            if (verb === 'restart') {
              restarts.push(unit);
              if (neverComesBack.has(unit)) {
                active.delete(unit);
              } else {
                active.add(unit);
              }
            }
            return Promise.resolve(answer(0));
          },
          loginctl: () => Promise.resolve(answer(0)),
          journalctl: () => Promise.resolve(0),
        },
      };
      await mkdir(
        host.unitDir,
        { recursive: true },
      );
      registerServiceCommands(
        harness.pluginContextFor('services'),
        host,
      );
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'restarts every running service of the installation, the gateway last',
      async () => {
        for (const tool of [
          'gateway',
          'renderer',
          'webui',
          'kiosk',
        ]) {
          await installUnit(tool);
        }
        active = new Set([
          unitName('gateway'),
          unitName('renderer'),
          unitName('webui'),
        ]);

        expect(await restart()).toEqual({
          restarted: [
            'renderer',
            'webui',
            'gateway',
          ],
        });
        expect(restarts).toEqual([
          unitName('renderer'),
          unitName('webui'),
          unitName('gateway'),
        ]);
        expect(active.has(unitName('kiosk'))).toBe(false);
      },
    );

    it(
      'restarts the named service alone, also when it was stopped',
      async () => {
        await installUnit('gateway');
        await installUnit('renderer');
        active = new Set([unitName('gateway')]);

        expect(await restart({ service: 'renderer' })).toEqual({ restarted: ['renderer'] });
        expect(restarts).toEqual([unitName('renderer')]);
      },
    );

    it(
      'refuses a service this installation does not have, and names the ones it has',
      async () => {
        await installUnit('gateway');
        await expect(restart({ service: 'renderer' })).rejects.toMatchObject({
          name: 'ServiceNotFoundError',
          message: '[plugin:services] This installation has no service \'renderer\'. Installed: gateway.',
        });
        expect(restarts).toEqual([]);
      },
    );

    it(
      'leaves the unit of another installation alone',
      async () => {
        await installUnit(
          'renderer',
          '/another/installation',
        );
        active = new Set([unitName('renderer')]);

        expect(await restart()).toEqual({ restarted: [] });
        await expect(restart({ service: 'renderer' })).rejects.toMatchObject({ name: 'ServiceNotFoundError' });
        expect(restarts).toEqual([]);
      },
    );

    it(
      'fails when a service is not running after its restart, and stops there',
      async () => {
        await installUnit('gateway');
        await installUnit('renderer');
        active = new Set([
          unitName('gateway'),
          unitName('renderer'),
        ]);
        neverComesBack = new Set([unitName('renderer')]);

        await expect(restart()).rejects.toMatchObject({
          name: 'ServiceRestartFailedError',
          message: '[plugin:services] catode-renderer.service is not running after the restart. See: catode renderer logs',
        });
        expect(restarts).toEqual([unitName('renderer')]);
      },
    );
  },
);

describe(
  'services plugin',
  () => {
    it(
      'registers no command outside an installer-made installation',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-services-' });
        try {
          await servicesPlugin.onRegister?.(harness.pluginContextFor('services'));
          expect(harness.commands.getDefinition('services:restart')).toBeUndefined();
        } finally {
          await harness.cleanup();
        }
      },
    );
  },
);
