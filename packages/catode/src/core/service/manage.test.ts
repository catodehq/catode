import {
  mkdir,
  mkdtemp,
  readFile,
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
import { isAppError } from '@/lib/errors';
import {
  controlService,
  installedServices,
  installService,
  runningServices,
  serviceState,
  showServiceLogs,
  uninstallService,
} from './manage';
import type { ServiceHost } from './manage';
import type {
  ProgramResult,
  Systemd,
} from './systemd';
import { renderUnit } from './unit';

const ok = (stdout = ''): ProgramResult => ({
  code: 0,
  stdout,
  stderr: '',
});

const failed = (stderr: string): ProgramResult => ({
  code: 1,
  stdout: '',
  stderr,
});

type FakeSystemd = Systemd & {
  calls: string[];
  active: Set<string>;
  lingering: boolean;
  reachable: boolean;
};

function fakeSystemd(): FakeSystemd {
  const fake: FakeSystemd = {
    calls: [],
    active: new Set(),
    lingering: false,
    reachable: true,
    systemctl(args) {
      fake.calls.push(`systemctl ${args.join(' ')}`);
      const [
        verb,
        ...rest
      ] = args;
      const unit = rest.at(-1) ?? '';
      if (verb === 'show-environment') {
        return Promise.resolve(fake.reachable ? ok() : failed('Failed to connect to bus: No medium found'));
      }
      if (verb === 'is-active') {
        return Promise.resolve(fake.active.has(unit) ? ok() : failed(''));
      }
      if (verb === 'start' || verb === 'restart') {
        fake.active.add(unit);
      }
      if (verb === 'stop' || verb === 'disable') {
        fake.active.delete(unit);
      }
      if (verb === 'show') {
        const unitShown = rest[0] ?? '';
        return Promise.resolve(ok(fake.active.has(unitShown)
          ? 'ActiveState=active\nSubState=running\nUnitFileState=enabled\nMainPID=4242\nNRestarts=3\n'
          + 'ActiveEnterTimestamp=Tue 2026-12-22 06:00:00 CET\n'
          : 'ActiveState=inactive\nSubState=dead\nUnitFileState=disabled\nMainPID=0\nNRestarts=0\nActiveEnterTimestamp=\n'));
      }
      return Promise.resolve(ok());
    },
    loginctl(args) {
      fake.calls.push(`loginctl ${args.join(' ')}`);
      return Promise.resolve(ok(fake.lingering ? 'yes\n' : 'no\n'));
    },
    journalctl(args) {
      fake.calls.push(`journalctl ${args.join(' ')}`);
      return Promise.resolve(0);
    },
  };
  return fake;
}

describe(
  'service management',
  () => {
    let root: string;
    let systemd: FakeSystemd;
    let host: ServiceHost;
    const gateway = {
      tool: 'gateway',
      description: 'catode gateway',
    };
    const unitFile = (tool: string): string => join(
      host.unitDir,
      `catode-${tool}.service`,
    );

    beforeEach(async () => {
      root = await mkdtemp(join(
        tmpdir(),
        'catode-service-',
      ));
      systemd = fakeSystemd();
      host = {
        home: join(
          root,
          'home',
        ),
        unitDir: join(
          root,
          'units',
        ),
        user: 'sign',
        systemd,
        settleMs: 0,
      };
    });

    afterEach(async () => {
      await rm(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'install writes the unit, enables it and starts it, and only reads the lingering state',
      async () => {
        const outcome = await installService(
          host,
          gateway,
        );

        expect(outcome).toEqual({
          unitPath: unitFile('gateway'),
          running: true,
          lingering: false,
        });
        expect(await readFile(
          unitFile('gateway'),
          'utf8',
        )).toBe(renderUnit({
          home: host.home,
          ...gateway,
        }));
        expect(systemd.calls).toEqual([
          'systemctl show-environment',
          'systemctl daemon-reload',
          'systemctl enable catode-gateway.service',
          'systemctl restart catode-gateway.service',
          'systemctl is-active --quiet catode-gateway.service',
          'loginctl show-user sign --property=Linger --value',
        ]);
        expect(systemd.calls.some((call) => call.includes('enable-linger'))).toBe(false);
      },
    );

    it(
      'install again rewrites a unit of the same installation',
      async () => {
        await installService(
          host,
          gateway,
        );
        await installService(
          host,
          {
            ...gateway,
            description: 'catode gateway, renamed',
          },
        );

        expect(await readFile(
          unitFile('gateway'),
          'utf8',
        )).toContain('Description=catode gateway, renamed\n');
      },
    );

    it(
      'install refuses a unit that belongs to another installation and leaves it alone',
      async () => {
        const other = renderUnit({
          home: '/somewhere/else',
          ...gateway,
        });
        await mkdir(
          host.unitDir,
          { recursive: true },
        );
        await writeFile(
          unitFile('gateway'),
          other,
        );

        await expect(installService(
          host,
          gateway,
        )).rejects.toSatisfy((error) => isAppError(error) && error.name === 'ServiceUnitForeignError');
        expect(await readFile(
          unitFile('gateway'),
          'utf8',
        )).toBe(other);
        expect(systemd.calls).toEqual([]);
      },
    );

    it(
      'install writes nothing when the user manager cannot be reached',
      async () => {
        systemd.reachable = false;

        await expect(installService(
          host,
          gateway,
        )).rejects.toSatisfy((error) => isAppError(error)
          && error.name === 'ServiceManagerUnavailableError'
          && error.message.includes('Failed to connect to bus'));
        await expect(readFile(unitFile('gateway'))).rejects.toMatchObject({ code: 'ENOENT' });
      },
    );

    it(
      'install refuses a tool name that is not a plain identifier',
      async () => {
        await expect(installService(
          host,
          {
            tool: '../escape',
            description: 'nope',
          },
        )).rejects.toSatisfy((error) => isAppError(error) && error.name === 'ServiceNameInvalidError');
      },
    );

    it(
      'uninstall stops, disables and deletes the unit, and is a no-op without one',
      async () => {
        await installService(
          host,
          gateway,
        );
        systemd.calls.length = 0;

        expect(await uninstallService(
          host,
          'gateway',
        )).toBe(true);
        await expect(readFile(unitFile('gateway'))).rejects.toMatchObject({ code: 'ENOENT' });
        expect(systemd.calls).toEqual([
          'systemctl disable --now catode-gateway.service',
          'systemctl daemon-reload',
          'systemctl reset-failed catode-gateway.service',
        ]);

        systemd.calls.length = 0;
        expect(await uninstallService(
          host,
          'gateway',
        )).toBe(false);
        expect(systemd.calls).toEqual([]);
      },
    );

    it(
      'start, stop and restart need an installed unit',
      async () => {
        await expect(controlService(
          host,
          'gateway',
          'start',
        )).rejects.toSatisfy((error) => isAppError(error)
          && error.name === 'ServiceNotInstalledError'
          && error.message.includes('catode gateway install'));

        await installService(
          host,
          gateway,
        );
        expect(await controlService(
          host,
          'gateway',
          'stop',
        )).toBe(false);
        expect(systemd.active.has('catode-gateway.service')).toBe(false);
        expect(await controlService(
          host,
          'gateway',
          'start',
        )).toBe(true);
      },
    );

    it(
      'reports a service that does not stay up as not running',
      async () => {
        await installService(
          host,
          gateway,
        );
        const start = systemd.systemctl;
        systemd.systemctl = async (args) => {
          const result = await start(args);
          systemd.active.clear();
          return result;
        };

        expect(await controlService(
          host,
          'gateway',
          'restart',
        )).toBe(false);
      },
    );

    it(
      'surfaces what systemctl said when a command fails',
      async () => {
        await installService(
          host,
          gateway,
        );
        systemd.systemctl = () => Promise.resolve(failed('Unit catode-gateway.service is masked.'));

        await expect(controlService(
          host,
          'gateway',
          'start',
        )).rejects.toSatisfy((error) => isAppError(error)
          && error.name === 'ServiceCommandFailedError'
          && error.message.includes('is masked'));
      },
    );

    it(
      'describes the state of a running, a stopped and a missing service',
      async () => {
        expect(await serviceState(
          host,
          'gateway',
        )).toMatchObject({
          unit: 'catode-gateway.service',
          installed: false,
          running: false,
        });

        await installService(
          host,
          gateway,
        );
        systemd.lingering = true;
        expect(await serviceState(
          host,
          'gateway',
        )).toEqual({
          unit: 'catode-gateway.service',
          unitPath: unitFile('gateway'),
          installed: true,
          enabled: true,
          running: true,
          state: 'active (running)',
          since: 'Tue 2026-12-22 06:00:00 CET',
          pid: 4242,
          restarts: 3,
          lingering: true,
        });

        await controlService(
          host,
          'gateway',
          'stop',
        );
        expect(await serviceState(
          host,
          'gateway',
        )).toMatchObject({
          installed: true,
          enabled: false,
          running: false,
          state: 'inactive (dead)',
          restarts: 0,
        });
      },
    );

    it(
      'logs reads the unit\'s journal, following only when asked to',
      async () => {
        await installService(
          host,
          gateway,
        );
        systemd.calls.length = 0;

        await showServiceLogs(
          host,
          'gateway',
          {
            lines: 20,
            follow: false,
          },
        );
        await showServiceLogs(
          host,
          'gateway',
          {
            lines: 5,
            follow: true,
          },
        );

        expect(systemd.calls).toEqual([
          'journalctl --user-unit catode-gateway.service --output cat --lines 20',
          'journalctl --user-unit catode-gateway.service --output cat --lines 5 --follow',
        ]);
      },
    );

    it(
      'lists only the units of this installation, and which of them run',
      async () => {
        expect(await installedServices(host)).toEqual([]);

        await installService(
          host,
          gateway,
        );
        await installService(
          host,
          {
            tool: 'webui',
            description: 'catode web UI',
          },
        );
        await writeFile(
          unitFile('other'),
          renderUnit({
            home: '/somewhere/else',
            tool: 'other',
            description: 'another installation',
          }),
        );
        await writeFile(
          join(
            host.unitDir,
            'pipewire.service',
          ),
          '[Service]\nExecStart=/usr/bin/pipewire\n',
        );
        await controlService(
          host,
          'webui',
          'stop',
        );

        expect(await installedServices(host)).toEqual([
          'gateway',
          'webui',
        ]);
        expect(await runningServices(host)).toEqual(['gateway']);
      },
    );
  },
);
