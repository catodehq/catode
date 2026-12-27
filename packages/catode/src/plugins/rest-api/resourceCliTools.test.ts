import {
  describe,
  expect,
  it,
} from 'vitest';
import type {
  Argv,
  Tool,
} from '@/cli';
import type { Plugin } from '@/core/plugin';
import { resourceCliTools } from './resourceCliTools';

function recordingYargs(): {
  argv: Argv;
  commands: string[];
} {
  const commands: string[] = [];
  const stub = {
    command: (name: string) => {
      commands.push(name);
      return stub;
    },
    positional: () => stub,
    option: () => stub,
    demandCommand: () => stub,
    strictCommands: () => stub,
  };
  return {
    argv: stub as unknown as Argv,
    commands,
  };
}

const collectionPlugin: Plugin = {
  name: 'widgets',
  resources: [
    {
      name: 'widgets',
      slice: 'widgets',
      key: 'id',
      commands: {
        create: 'widgets:create',
        delete: 'widgets:delete',
      },
    },
  ],
};

const fullCrudPlugin: Plugin = {
  name: 'gadgets',
  resources: [
    {
      name: 'gadgets',
      slice: 'gadgets',
      key: 'name',
      commands: {
        create: 'gadgets:create',
        update: 'gadgets:update',
        delete: 'gadgets:delete',
      },
    },
  ],
};

const singletonPlugin: Plugin = {
  name: 'status',
  resources: [
    {
      name: 'status',
      slice: 'status',
      kind: 'singleton',
    },
  ],
};

const customToolPlugin: Plugin = {
  name: 'things',
  resources: [
    {
      name: 'things',
      slice: 'things',
      key: 'id',
    },
  ],
  tools: [
    {
      name: 'things',
      description: 'bespoke',
      run: async () => undefined,
    },
  ],
};

function byName(tools: Tool[]): Map<string, Tool> {
  return new Map(tools.map((tool) => [
    tool.name,
    tool,
  ]));
}

describe(
  'resourceCliTools',
  () => {
    it(
      'synthesizes one tool per resource and skips names owned by a bespoke tool',
      () => {
        const tools = resourceCliTools([
          collectionPlugin,
          singletonPlugin,
          customToolPlugin,
        ]);
        expect(tools.map((tool) => tool.name).sort()).toEqual([
          'status',
          'widgets',
        ]);
        expect(tools.find((tool) => tool.name === 'things')).toBeUndefined();
      },
    );

    it(
      'singleton → bare read (has run); collection → sub-commands (builder, no run)',
      () => {
        const tools = byName(resourceCliTools([
          collectionPlugin,
          singletonPlugin,
        ]));
        expect(typeof tools.get('status')?.run).toBe('function');
        expect(typeof tools.get('widgets')?.builder).toBe('function');
        expect(tools.get('widgets')?.run).toBeUndefined();
      },
    );

    it(
      'collection registers list/get always, plus only the declared mutation verbs',
      () => {
        const widgets = byName(resourceCliTools([collectionPlugin])).get('widgets');
        const rec = recordingYargs();
        widgets?.builder?.(
          rec.argv,
          {} as never,
        );
        expect(rec.commands).toEqual([
          'list',
          'get <id>',
          'create <body>',
          'delete <id>',
        ]);

        const gadgets = byName(resourceCliTools([fullCrudPlugin])).get('gadgets');
        const recFull = recordingYargs();
        gadgets?.builder?.(
          recFull.argv,
          {} as never,
        );
        expect(recFull.commands).toEqual([
          'list',
          'get <name>',
          'create <body>',
          'update <name> <body>',
          'delete <name>',
        ]);
      },
    );

    it(
      'adds one verb per declared action, after the generated ones',
      () => {
        const gadgets = byName(resourceCliTools([
          {
            name: 'gadgets',
            resources: [
              {
                name: 'gadgets',
                slice: 'gadgets',
                key: 'name',
                actions: {
                  wind: 'gadgets:wind',
                  'spin-up': 'gadgets:spin-up',
                },
              },
            ],
          },
        ])).get('gadgets');
        const rec = recordingYargs();
        gadgets?.builder?.(
          rec.argv,
          {} as never,
        );
        expect(rec.commands).toEqual([
          'list',
          'get <name>',
          'wind <name>',
          'spin-up <name>',
        ]);
      },
    );
  },
);
