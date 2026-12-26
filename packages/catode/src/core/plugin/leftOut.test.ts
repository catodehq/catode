import {
  mkdtemp,
  readdir,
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
import { createError } from '@/lib/errors';
import {
  pluginsToLeaveOut,
  readLeftOutPlugins,
  recordLeftOutPlugins,
} from './leftOut';
import type { LeftOutPlugin } from './leftOut';
import type { Plugin } from './types';

describe(
  'pluginsToLeaveOut',
  () => {
    const plugins: Plugin[] = [
      { name: 'bundled' },
      { name: 'a' },
      {
        name: 'needs-a',
        dependencies: ['a'],
      },
      {
        name: 'bundled-needs-a',
        dependencies: ['a'],
      },
      { name: 'b' },
    ];
    const optional = [
      'a',
      'needs-a',
      'b',
    ];
    const error = createError({
      name: 'PluginStartFailedError',
      component: 'plugin:a',
      message: 'exploded',
    });

    it(
      'leaves out nothing when the failure is about no plugin',
      () => {
        expect(pluginsToLeaveOut({
          failure: undefined,
          error,
          plugins,
          optional,
        })).toEqual([]);
      },
    );

    it(
      'leaves out nothing when no plugin the failure is about is optional',
      () => {
        expect(pluginsToLeaveOut({
          failure: {
            phase: 'onStart',
            plugins: ['bundled'],
          },
          error,
          plugins,
          optional,
        })).toEqual([]);
      },
    );

    it(
      'leaves out nothing when the optional plugin the failure is about is not among the plugins',
      () => {
        expect(pluginsToLeaveOut({
          failure: {
            phase: 'onStart',
            plugins: [
              'bundled',
              'a',
            ],
          },
          error,
          plugins: plugins.filter((plugin) => plugin.name !== 'a'),
          optional,
        })).toEqual([]);
      },
    );

    it(
      'leaves out the first optional plugin the failure is about, with the error\'s message without its component',
      () => {
        expect(pluginsToLeaveOut({
          failure: {
            phase: 'onStart',
            plugins: [
              'bundled',
              'b',
              'a',
            ],
          },
          error,
          plugins,
          optional,
        })).toEqual([
          {
            plugin: 'b',
            phase: 'onStart',
            message: 'exploded',
            time: expect.any(String) as unknown,
          },
        ]);
      },
    );

    it(
      'leaves out the optional plugins that depend on it, and no plugin that is not optional',
      () => {
        expect(pluginsToLeaveOut({
          failure: {
            phase: 'onRegister',
            plugins: ['a'],
          },
          error,
          plugins,
          optional,
        }).map(({
          plugin,
          phase,
          message,
        }) => ({
          plugin,
          phase,
          message,
        }))).toEqual([
          {
            plugin: 'a',
            phase: 'onRegister',
            message: 'exploded',
          },
          {
            plugin: 'needs-a',
            phase: 'dependency',
            message: 'needs \'a\', which was left out',
          },
        ]);
      },
    );
  },
);

describe(
  'the record of plugins left out',
  () => {
    let dataDir: string;
    const leftOut: LeftOutPlugin[] = [
      {
        plugin: 'boom',
        phase: 'onStart',
        message: 'start exploded',
        time: '2026-12-26T00:00:00.000Z',
      },
    ];

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-left-out-',
      ));
    });

    afterEach(async () => {
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'is read back as it was written',
      async () => {
        await recordLeftOutPlugins(
          dataDir,
          leftOut,
        );
        expect(await readLeftOutPlugins(dataDir)).toEqual(leftOut);
      },
    );

    it(
      'is removed, not written empty, when nothing was left out',
      async () => {
        await recordLeftOutPlugins(
          dataDir,
          leftOut,
        );
        await recordLeftOutPlugins(
          dataDir,
          [],
        );
        expect(await readdir(dataDir)).toEqual([]);
        expect(await readLeftOutPlugins(dataDir)).toEqual([]);
      },
    );

    it(
      'writes nothing when nothing was left out and there is no record',
      async () => {
        await recordLeftOutPlugins(
          dataDir,
          [],
        );
        expect(await readdir(dataDir)).toEqual([]);
      },
    );

    it(
      'is empty when no gateway has written one',
      async () => {
        expect(await readLeftOutPlugins(dataDir)).toEqual([]);
      },
    );

    it(
      'is empty when the file does not hold a list of left-out plugins',
      async () => {
        await writeFile(
          join(
            dataDir,
            'plugin-start-failures.json',
          ),
          '{"plugin":"boom"}',
        );
        expect(await readLeftOutPlugins(dataDir)).toEqual([]);
      },
    );
  },
);
