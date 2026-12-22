import type {
  Arguments,
  Argv,
} from 'yargs';
import type { Plugin } from '@/core/plugin';
import type {
  App,
  CreateAppOptions,
} from '@/createApp';

/**
 * Marks a tool whose `run` is a long-running foreground process. The CLI then
 * adds `install`, `uninstall`, `start`, `stop`, `restart`, `status` and `logs`
 * sub-commands that manage it as a systemd user unit running `catode <name>`.
 */
export type ToolService = {
  /** The unit's `Description=`. */
  description: string;
};

export type Tool = {
  name: string;
  description: string;
  builder?: (yargs: Argv, ctx: ToolContext) => Argv;
  run?: (argv: Arguments, ctx: ToolContext) => Promise<number | void>;
  service?: ToolService;
};

export type ToolContext = {
  plugins: Plugin[];
  /** Every tool of this invocation: built-in, plugin-contributed and explicit. */
  tools: readonly Tool[];
  argv: string[];
  buildApp: (overrides?: Partial<CreateAppOptions>) => Promise<App>;
};

export type RunCliOptions = {
  argv: string[];
  plugins: Plugin[];
  tools?: Tool[];
};
