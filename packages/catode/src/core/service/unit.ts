import { homedir } from 'node:os';
import { join } from 'node:path';
import { HOME_ENV } from '@/core/config';
import { wrapperPath } from '@/core/installation';

const UNIT_PREFIX = 'catode-';
const UNIT_SUFFIX = '.service';

export const unitName = (tool: string): string => `${UNIT_PREFIX}${tool}${UNIT_SUFFIX}`;

export function toolOfUnit(fileName: string): string | undefined {
  return fileName.startsWith(UNIT_PREFIX) && fileName.endsWith(UNIT_SUFFIX)
    ? fileName.slice(
        UNIT_PREFIX.length,
        -UNIT_SUFFIX.length,
      )
    : undefined;
}

export function userUnitDir(env: NodeJS.ProcessEnv = process.env): string {
  const configHome = env['XDG_CONFIG_HOME'];
  return join(
    configHome === undefined || configHome === ''
      ? join(
          homedir(),
          '.config',
        )
      : configHome,
    'systemd',
    'user',
  );
}

// systemd expands % specifiers everywhere and $ variables in command lines.
const escapeValue = (value: string): string => value.replaceAll(
  '%',
  '%%',
);

const quote = (value: string): string => `"${escapeValue(value).replaceAll(
  '\\',
  '\\\\',
).replaceAll(
  '"',
  '\\"',
)}"`;

const quoteExec = (value: string): string => quote(value).replaceAll(
  '$',
  '$$$$',
);

const homeLine = (home: string): string => `Environment=${quote(`${HOME_ENV}=${home}`)}`;

export type UnitOptions = {
  home: string;
  tool: string;
  description: string;
};

export function renderUnit(options: UnitOptions): string {
  const {
    home,
    tool,
    description,
  } = options;
  return [
    '[Unit]',
    `Description=${escapeValue(description)}`,
    'StartLimitIntervalSec=0',
    '',
    '[Service]',
    'Type=exec',
    homeLine(home),
    `WorkingDirectory=${escapeValue(home)}`,
    `ExecStart=${quoteExec(wrapperPath(home))} ${tool}`,
    'Restart=always',
    'RestartSec=5',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

export const unitBelongsTo = (
  unitText: string,
  home: string,
): boolean => unitText.split('\n').includes(homeLine(home));
