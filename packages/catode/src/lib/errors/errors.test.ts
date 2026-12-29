import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  createError,
  ensureAppError,
  isAppError,
  plainMessage,
} from './errors';

describe(
  'createError',
  () => {
    it(
      'prefixes the message with a framework component tag',
      () => {
        const err = createError({
          name: 'TestError',
          component: 'store',
          message: 'kaboom',
        });
        expect(err.name).toBe('TestError');
        expect(err.message).toBe('[store] kaboom');
        expect(err.component).toBe('store');
        expect(isAppError(err)).toBe(true);
      },
    );

    it(
      'accepts an arbitrary component string for external plugins',
      () => {
        const err = createError({
          name: 'MyPluginThingError',
          component: 'MyPlugin',
          message: 'something happened',
          metadata: { id: 42 },
        });
        expect(err.message).toBe('[MyPlugin] something happened');
        expect(err.component).toBe('MyPlugin');
        expect(err.metadata).toEqual({ id: 42 });
      },
    );

    it(
      'takes only a name that ends in Error',
      () => {
        createError({
          // @ts-expect-error -- a name ends in Error
          name: 'DeskNotFound',
          message: 'no desk',
        });
      },
    );

    it(
      'carries the kind it is given and none otherwise',
      () => {
        expect(createError({
          kind: 'not-found',
          name: 'DeskNotFoundError',
          message: 'no desk',
        }).kind).toBe('not-found');
        expect(createError({
          name: 'DeskNotFoundError',
          message: 'no desk',
        })).not.toHaveProperty('kind');
      },
    );

    it(
      'takes only a known kind',
      () => {
        createError({
          // @ts-expect-error -- no such kind
          kind: 'missing',
          name: 'DeskNotFoundError',
          message: 'no desk',
        });
      },
    );

    it(
      'omits the prefix when component is absent',
      () => {
        const err = createError({
          name: 'NakedError',
          message: 'bare message',
        });
        expect(err.message).toBe('bare message');
        expect(err.component).toBeUndefined();
      },
    );

    it(
      'preserves the cause chain',
      () => {
        const root = new Error('original');
        const wrapped = createError({
          name: 'WrappedError',
          component: 'store',
          message: 'wrap',
          cause: root,
        });
        expect(wrapped.cause).toBe(root);
      },
    );
  },
);

describe(
  'ensureAppError',
  () => {
    it(
      'returns an existing AppError untouched',
      () => {
        const original = createError({
          name: 'CronNotFoundError',
          component: 'Cron',
          message: 'gone',
        });
        const result = ensureAppError(
          original,
          { name: 'PluginStartFailedError' },
        );
        expect(result).toBe(original);
      },
    );

    it(
      'wraps a raw Error, preserving it as the cause',
      () => {
        const raw = new TypeError('boom');
        const result = ensureAppError(
          raw,
          {
            name: 'PluginStartFailedError',
            component: 'plugin',
            metadata: {
              plugin: 'mqtt',
              phase: 'onStart',
            },
          },
        );
        expect(isAppError(result)).toBe(true);
        expect(result.name).toBe('PluginStartFailedError');
        expect(result.component).toBe('plugin');
        expect(result.message).toBe('[plugin] boom');
        expect(result.cause).toBe(raw);
        expect(result.metadata).toEqual({
          plugin: 'mqtt',
          phase: 'onStart',
        });
      },
    );

    it(
      'stringifies a non-Error thrown value for the message',
      () => {
        const result = ensureAppError(
          'just a string',
          { name: 'EventHandlerError' },
        );
        expect(result.message).toBe('just a string');
        expect(result.cause).toBe('just a string');
        expect(result.component).toBeUndefined();
      },
    );

    it(
      'prefers an explicit fallback message',
      () => {
        const result = ensureAppError(
          new Error('inner'),
          {
            name: 'EventHandlerError',
            message: 'while dispatching foo:bar',
          },
        );
        expect(result.message).toBe('while dispatching foo:bar');
      },
    );

    describe(
      'plainMessage',
      () => {
        it(
          'drops the component prefix of an app error',
          () => {
            expect(plainMessage(createError({
              name: 'OutputNotDisplayingError',
              component: 'plugin:outputs',
              message: 'No channel displayed on \'main\'',
            }))).toBe('No channel displayed on \'main\'');
          },
        );

        it(
          'leaves any other error or value as it is',
          () => {
            expect(plainMessage(new Error('[not] a prefix'))).toBe('[not] a prefix');
            expect(plainMessage('boom')).toBe('boom');
          },
        );
      },
    );
  },
);
