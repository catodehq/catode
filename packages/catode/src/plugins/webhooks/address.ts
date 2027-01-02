import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { PluginContext } from '@/core/plugin';
import type { AddressesState } from '@/plugins/addresses';
import type { WebhookTokensState } from './types';

export function tokensOf(context: PluginContext): WebhookTokensState {
  return context.store.slice<WebhookTokensState>('webhook-tokens').get();
}

/** Gives the webhook a new token: its first one, or one that replaces the one it had. */
export function setNewToken(
  context: PluginContext,
  name: string,
): void {
  context.bus.emit(
    'webhooks:token-set',
    {
      name,
      token: randomBytes(24).toString('base64url'),
    },
  );
}

export function isTokenOf(
  tokens: WebhookTokensState,
  name: string,
  token: string,
): boolean {
  const expected = tokens[name];
  return expected !== undefined && timingSafeEqual(
    digest(expected),
    digest(token),
  );
}

function digest(text: string): Buffer {
  return createHash('sha256').update(text)
    .digest();
}

export function tokenPath(
  name: string,
  token: string,
): string {
  return `/${name}/trigger/${token}`;
}

/** The URL an outside service calls, with the webhook's token in it. None while the REST API states no address. */
export function webhookAddress(
  tokens: WebhookTokensState,
  addresses: AddressesState,
  name: string,
): string | undefined {
  const token = tokens[name];
  const api = addresses['rest-api:api'];
  return token === undefined || api === undefined
    ? undefined
    : `${api.url}/webhooks${tokenPath(
      name,
      token,
    )}`;
}
