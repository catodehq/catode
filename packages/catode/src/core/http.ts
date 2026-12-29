import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type {
  CommandArgs,
  CommandMap,
  CommandResult,
} from '@catode/catode/wire';

export type HttpServer = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression<RawServerDefault>,
  RawReplyDefaultExpression<RawServerDefault>,
  FastifyBaseLogger,
  ZodTypeProvider
>;

export type HttpReply = FastifyReply;

export type HttpRequest = FastifyRequest;

export type RequestCommands = {
  /** Runs a command as the caller of this request: refused unless the caller's role allows the command. */
  execute: {
    <K extends keyof CommandMap>(command: Record<K, CommandArgs<K>>): Promise<CommandResult<K>>;
    (command: Record<string, unknown>): Promise<unknown>;
  };
};

declare module 'fastify' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface FastifyRequest {
    commands: RequestCommands;
  }
}
