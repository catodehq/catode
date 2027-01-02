import type {
  CollectionCommands,
  CollectionEvents,
} from '@/core/collection';
import type { z } from '@/core/zod';
import type {
  webhooks,
  webhookSchema,
} from './webhooksPlugin';

export type Webhook = z.infer<typeof webhookSchema>;

export type WebhooksState = Record<string, Webhook>;

export type WebhookInput = z.input<typeof webhookSchema>;

export type WebhookPatch = z.input<typeof webhooks.patchSchema>;

export type WebhookRun = {
  name: string;
  status: 'success' | 'error';
  startedAt: number;
  finishedAt: number;
  error?: {
    message: string;
  };
};

export type WebhookRunsState = Record<string, WebhookRun>;

/** The token of each webhook, by the webhook's name. */
export type WebhookTokensState = Record<string, string>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap extends CollectionEvents<typeof webhooks> {
    'webhooks:fire-completed': {
      name: string;
      startedAt: number;
      finishedAt: number;
    };
    'webhooks:fire-errored': {
      name: string;
      startedAt: number;
      finishedAt: number;
      message: string;
    };
    'webhooks:token-set': {
      name: string;
      token: string;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap extends CollectionCommands<typeof webhooks> {
    'webhooks:enable': { args: { name: string } };
    'webhooks:disable': { args: { name: string } };
    'webhooks:trigger': { args: { name: string } };
    'webhooks:fire': { args: { name: string } };
    'webhooks:replace-token': {
      args: { name: string };
      result: string | undefined;
    };
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface QueryMap {
    'webhooks:address': {
      args: { name: string };
      result: string | undefined;
    };
  }
}
