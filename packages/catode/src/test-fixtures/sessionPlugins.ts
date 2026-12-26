import type { Plugin } from '@/core/plugin';
import { z } from '@/core/zod';

export type Session = {
  account: string;
  send: (text: string) => string;
};

export const sessionArgsSchema = z.object({ account: z.string().default('main') });

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface MethodMap {
    'acme:session': {
      args: z.input<typeof sessionArgsSchema>;
      result: Session;
    };
  }
}

export type SessionPlugins = {
  provider: Plugin;
  consumer: Plugin;
  opened: () => number;
  received: Session[];
  sent: string[];
};

/**
 * `acme` offers the method `acme:session`, which opens one session per account and returns it again on later calls.
 * `acme-user` depends on it and calls the method in `onStart` and in its command `acme-user:send`.
 */
export function createSessionPlugins(): SessionPlugins {
  const sessions = new Map<string, Session>();
  const received: Session[] = [];
  const sent: string[] = [];

  const provider: Plugin = {
    name: 'acme',

    onRegister(context) {
      context.methods.register({
        name: 'acme:session',
        description: 'The open session of an account.',
        schema: sessionArgsSchema,
        handler: async ({ account }) => {
          const open = sessions.get(account);
          if (open !== undefined) {
            return open;
          }
          const session: Session = {
            account,
            send: (text) => `${account} sent ${text}`,
          };
          sessions.set(
            account,
            session,
          );
          return session;
        },
      });
    },
  };

  const consumer: Plugin = {
    name: 'acme-user',
    dependencies: ['acme'],

    onRegister(context) {
      context.commands.register({
        name: 'acme-user:send',
        schema: z.object({ text: z.string() }),
        handler: async ({ text }) => {
          const session = await context.methods.call('acme:session');
          received.push(session);
          sent.push(session.send(text));
        },
      });
    },

    async onStart(context) {
      received.push(await context.methods.call('acme:session'));
    },
  };

  return {
    provider,
    consumer,
    opened: () => sessions.size,
    received,
    sent,
  };
}
