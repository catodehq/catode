import {
  describe,
  expect,
  it,
} from 'vitest';
import { isAppError } from '@/lib/errors';
import { Authenticator } from './Authenticator';
import type { AuthnRequest } from './Authenticator';

const ANON: AuthnRequest = {};

describe(
  'Authenticator',
  () => {
    it(
      'returns disabled when no handler is registered',
      async () => {
        const authn = new Authenticator();
        expect(authn.hasHandler()).toBe(false);
        expect(await authn.authenticate(ANON)).toEqual({ kind: 'disabled' });
      },
    );

    it(
      'delegates to the registered handler',
      async () => {
        const authn = new Authenticator();
        authn.register((request) =>
          request.token === 'good'
            ? {
                kind: 'principal',
                role: 'operator',
                via: 'token',
              }
            : { kind: 'anonymous' });
        expect(authn.hasHandler()).toBe(true);
        expect(await authn.authenticate({ token: 'good' })).toEqual({
          kind: 'principal',
          role: 'operator',
          via: 'token',
        });
        expect(await authn.authenticate(ANON)).toEqual({ kind: 'anonymous' });
      },
    );

    it(
      'throws AuthnHandlerAlreadyRegisteredError on a second register',
      () => {
        const authn = new Authenticator();
        authn.register(() => ({ kind: 'anonymous' }));
        let caught: unknown;
        try {
          authn.register(() => ({ kind: 'anonymous' }));
        } catch (error) {
          caught = error;
        }
        expect(isAppError(caught) && caught.name).toBe('AuthnHandlerAlreadyRegisteredError');
      },
    );
  },
);
