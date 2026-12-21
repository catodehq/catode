import type {
  Arguments,
  Argv,
} from 'yargs';
import type { Plugin } from '@/core/plugin';
import type {
  App,
  CreateAppOptions,
} from '@/createApp';

export type Tool = {
  name: string;
  description: string;
  builder?: (yargs: Argv, ctx: ToolContext) => Argv;
  run?: (argv: Arguments, ctx: ToolContext) => Promise<number | void>;
};

export type ToolContext = {
  plugins: Plugin[];
  argv: string[];
  buildApp: (overrides?: Partial<CreateAppOptions>) => Promise<App>;
};

export type RunCliOptions = {
  argv: string[];
  plugins: Plugin[];
  tools?: Tool[];
};
