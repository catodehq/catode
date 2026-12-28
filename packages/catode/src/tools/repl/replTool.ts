import type { Tool } from '@/cli';
import { runRepl } from './runRepl';

export const replTool: Tool = {
  name: 'repl',
  description: 'Open an interactive console on a running gateway',
  async run(
    _argv,
    ctx,
  ) {
    await runRepl(ctx.argv);
  },
};
