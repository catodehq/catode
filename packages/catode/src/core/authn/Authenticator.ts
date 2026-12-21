import type { AuthResult } from '@/core/auth';
import { createError } from '@/lib/errors';

export type AuthnRequest = {
  token?: string;
  trustedSourceAddress?: string;
};

export type AuthnHandler = (request: AuthnRequest) => AuthResult | Promise<AuthResult>;

export class Authenticator {
  private handler: AuthnHandler | null = null;

  register(handler: AuthnHandler): void {
    if (this.handler !== null) {
      throw createError({
        name: 'AuthnHandlerAlreadyRegisteredError',
        component: 'authn',
        message: 'An authentication handler is already registered',
      });
    }
    this.handler = handler;
  }

  hasHandler(): boolean {
    return this.handler !== null;
  }

  async authenticate(request: AuthnRequest): Promise<AuthResult> {
    if (this.handler === null) {
      return { kind: 'disabled' };
    }
    return this.handler(request);
  }
}
