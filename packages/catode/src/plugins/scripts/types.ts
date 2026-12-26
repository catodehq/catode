import type { Command } from '@/core/command';
import type { z } from '@/core/zod';
import type {
  scriptCreateSchema,
  scriptPatchSchema,
  scriptSchema,
} from './scriptsPlugin';

export type Script = z.infer<typeof scriptSchema>;

export type ScriptsState = Record<string, Script>;

export type ScriptInput = z.input<typeof scriptCreateSchema>;

export type ScriptPatch = z.input<typeof scriptPatchSchema>;

export type ScriptRun = {
  name: string;
  status: 'running' | 'success' | 'error' | 'stopped';
  startedAt: number;
  finishedAt?: number;
  error?: {
    stepIndex: number;
    message: string;
  };
};

export type ScriptRunsState = Record<string, ScriptRun>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'scripts:created': Script;
    'scripts:updated': Script;
    'scripts:deleted': { name: string };
    'scripts:run-started': {
      name: string;
      startedAt: number;
    };
    'scripts:run-completed': {
      name: string;
      finishedAt: number;
    };
    'scripts:run-stopped': {
      name: string;
      finishedAt: number;
    };
    'scripts:run-errored': {
      name: string;
      stepIndex: number;
      message: string;
      finishedAt: number;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'scripts:create': { args: z.input<typeof scriptCreateSchema> };
    'scripts:update': {
      args: {
        name: string;
        patch: z.input<typeof scriptPatchSchema>;
      };
    };
    'scripts:delete': { args: { name: string } };
    'scripts:run': { args: { name: string } };
    'scripts:stop': { args: { name: string } };
  }
}

export type Step = Command;
