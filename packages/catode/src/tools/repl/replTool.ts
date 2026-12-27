import type { Tool } from '@/cli';
import { runRepl } from './runRepl';

export const replTool: Tool = {
  name: 'repl',
  description: 'Connect a REPL to a running catode service over dev-http',
  async run(
    _argv,
    ctx,
  ) {
    await runRepl(ctx.argv);
  },
};
