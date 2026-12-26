import type { Plugin } from '@/core/plugin';
import { z } from '@/core/zod';

export type Session = {
  account: string;
  send: (text: string) => string;
};

export type AcmeMethods = {
  getSession: (account?: string) => Promise<Session>;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface MethodMap {
    acme: AcmeMethods;
  }
}

export function createSession(account: string): Session {
  return {
    account,
    send: (text) => `${account} sent ${text}`,
  };
}

export type SessionPlugins = {
  provider: Plugin;
  consumer: Plugin;
  received: Session[];
  sent: string[];
};

/**
 * `acme` provides `getSession`, which opens one session per account and returns it again on later calls.
 * `acme-user` depends on it and calls `getSession` in `onStart` and in its command `acme-user:send`.
 */
export function createSessionPlugins(): SessionPlugins {
  const sessions = new Map<string, Session>();
  const received: Session[] = [];
  const sent: string[] = [];

  const methods: AcmeMethods = {
    getSession: async (account = 'main') => {
      const open = sessions.get(account);
      if (open !== undefined) {
        return open;
      }
      const session = createSession(account);
      sessions.set(
        account,
        session,
      );
      return session;
    },
  };

  const provider: Plugin = {
    name: 'acme',

    onRegister(context) {
      context.provideMethods(methods);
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
          const session = await context.methods.acme.getSession();
          received.push(session);
          sent.push(session.send(text));
        },
      });
    },

    async onStart(context) {
      received.push(await context.methods.acme.getSession());
    },
  };

  return {
    provider,
    consumer,
    received,
    sent,
  };
}
