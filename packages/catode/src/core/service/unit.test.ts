import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  renderUnit,
  toolOfUnit,
  unitBelongsTo,
  unitName,
  userUnitDir,
} from './unit';

describe(
  'service units',
  () => {
    it(
      'renders a unit that runs the installation\'s own wrapper',
      () => {
        expect(renderUnit({
          home: '/home/sign/.catode',
          tool: 'gateway',
          description: 'catode gateway',
        })).toBe([
          '[Unit]',
          'Description=catode gateway',
          'StartLimitIntervalSec=0',
          '',
          '[Service]',
          'Type=exec',
          'Environment="CATODE_HOME=/home/sign/.catode"',
          'WorkingDirectory=/home/sign/.catode',
          'ExecStart="/home/sign/.catode/bin/catode" gateway',
          'Restart=always',
          'RestartSec=5',
          '',
          '[Install]',
          'WantedBy=default.target',
          '',
        ].join('\n'));
      },
    );

    it(
      'escapes what systemd would expand or split',
      () => {
        const unit = renderUnit({
          home: '/srv/my signs/100%/$HOME "x"',
          tool: 'webui',
          description: 'catode 100% web UI',
        });

        expect(unit).toContain('Description=catode 100%% web UI\n');
        expect(unit).toContain('Environment="CATODE_HOME=/srv/my signs/100%%/$HOME \\"x\\""\n');
        expect(unit).toContain('WorkingDirectory=/srv/my signs/100%%/$HOME "x"\n');
        expect(unit).toContain('ExecStart="/srv/my signs/100%%/$$HOME \\"x\\"/bin/catode" webui\n');
      },
    );

    it(
      'recognizes its own units by the installation they were written for',
      () => {
        const unit = renderUnit({
          home: '/home/sign/.catode',
          tool: 'gateway',
          description: 'catode gateway',
        });

        expect(unitBelongsTo(
          unit,
          '/home/sign/.catode',
        )).toBe(true);
        expect(unitBelongsTo(
          unit,
          '/home/sign/.catode-staging',
        )).toBe(false);
        expect(unitBelongsTo(
          '[Service]\nExecStart=/usr/bin/other\n',
          '/home/sign/.catode',
        )).toBe(false);
      },
    );

    it(
      'maps tool names to unit file names and back',
      () => {
        expect(unitName('gateway')).toBe('catode-gateway.service');
        expect(toolOfUnit('catode-gateway.service')).toBe('gateway');
        expect(toolOfUnit('catode-gateway.service.tmp')).toBeUndefined();
        expect(toolOfUnit('pipewire.service')).toBeUndefined();
      },
    );

    it(
      'follows XDG_CONFIG_HOME for the unit directory',
      () => {
        expect(userUnitDir({ XDG_CONFIG_HOME: '/custom/config' })).toBe('/custom/config/systemd/user');
        expect(userUnitDir({})).toMatch(/\/\.config\/systemd\/user$/);
      },
    );
  },
);
