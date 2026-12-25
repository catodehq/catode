import type { z } from '@/core/zod';
import type {
  webhookPatchSchema,
  webhookSchema,
} from './webhooksPlugin';

export type Webhook = z.infer<typeof webhookSchema>;

export type WebhooksState = Record<string, Webhook>;

export type WebhookInput = z.input<typeof webhookSchema>;

export type WebhookPatch = z.input<typeof webhookPatchSchema>;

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

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'webhooks:created': Webhook;
    'webhooks:updated': Webhook;
    'webhooks:deleted': { name: string };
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
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'webhooks:create': WebhookInput;
    'webhooks:update': {
      name: string;
      patch: WebhookPatch;
    };
    'webhooks:delete': { name: string };
    'webhooks:enable': { name: string };
    'webhooks:disable': { name: string };
    'webhooks:fire': { name: string };
  }
}
