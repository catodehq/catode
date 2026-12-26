import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { createSession } from '@/test-fixtures/sessionPlugins';
import type { AcmeMethods } from '@/test-fixtures/sessionPlugins';
import { MethodRegistry } from './MethodRegistry';

describe(
  'MethodRegistry',
  () => {
    let registry: MethodRegistry;

    const session = createSession('main');
    const acmeMethods: AcmeMethods = { getSession: async () => session };

    const readAcme = (): unknown => registry.byPlugin.acme;

    beforeEach(() => {
      registry = new MethodRegistry();
    });

    it(
      'offers what a plugin provided under the plugin\'s name',
      async () => {
        registry.provide(
          'acme',
          acmeMethods,
        );
        expect(registry.byPlugin.acme.getSession).toBe(acmeMethods.getSession);
        expect(await registry.byPlugin.acme.getSession()).toBe(session);
      },
    );

    it(
      'refuses a second set of methods from the same plugin',
      () => {
        registry.provide(
          'acme',
          acmeMethods,
        );
        expect(() => registry.provide(
          'acme',
          acmeMethods,
        )).toThrowError(expect.objectContaining({
          name: 'MethodsAlreadyProvidedError',
          message: '[method] Plugin \'acme\' already provided its methods',
          metadata: { plugin: 'acme' },
        }));
      },
    );

    it(
      'keeps the functions a plugin provided when the plugin changes its object afterwards',
      async () => {
        const provided = { ...acmeMethods };
        registry.provide(
          'acme',
          provided,
        );
        provided.getSession = async () => createSession('other');
        expect(await registry.byPlugin.acme.getSession()).toBe(session);
        expect(Object.isFrozen(registry.byPlugin.acme)).toBe(true);
      },
    );

    it(
      'names the plugin when a registered plugin has provided no methods',
      () => {
        registry.reserve('acme');
        expect(readAcme).toThrowError(expect.objectContaining({
          name: 'MethodsNotProvidedError',
          message: '[method] Plugin \'acme\' has provided no methods. A plugin that calls them lists \'acme\' in its dependencies',
          metadata: { plugin: 'acme' },
        }));
      },
    );

    it(
      'offers the methods of a plugin that was reserved first, and keeps them when it is reserved again',
      async () => {
        registry.reserve('acme');
        registry.provide(
          'acme',
          acmeMethods,
        );
        registry.reserve('acme');
        expect(await registry.byPlugin.acme.getSession()).toBe(session);
      },
    );

    it(
      'has nothing under the name of a plugin that is not registered',
      () => {
        expect(readAcme()).toBeUndefined();
      },
    );

    it(
      'can be listed, compared and serialized while a registered plugin has provided nothing',
      () => {
        registry.reserve('acme-user');
        registry.provide(
          'acme',
          acmeMethods,
        );
        expect(Object.keys(registry.byPlugin)).toEqual(['acme']);
        expect({ methods: registry.byPlugin }).toEqual({ methods: registry.byPlugin });
        expect(JSON.stringify(registry.byPlugin)).toBe('{"acme":{}}');
      },
    );

    it(
      'types a call from the MethodMap entry of the plugin',
      async () => {
        registry.provide(
          'acme',
          acmeMethods,
        );
        const result = await registry.byPlugin.acme.getSession('main');
        expect(result.send('hi')).toBe('main sent hi');

        const mistyped = (): void => {
          // @ts-expect-error -- `getSesion` is not a method of `acme`
          void registry.byPlugin.acme.getSesion();
          // @ts-expect-error -- the account is a string
          void registry.byPlugin.acme.getSession(5);
          // @ts-expect-error -- no plugin `nobody` has an entry in MethodMap
          void registry.byPlugin.nobody;
          // @ts-expect-error -- the methods of a plugin cannot be replaced
          registry.byPlugin.acme.getSession = acmeMethods.getSession;
        };
        expect(mistyped).toBeTypeOf('function');
      },
    );
  },
);

describe(
  'methods in a plugin context',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-methods-' });
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'provides under the name of the plugin the context belongs to, for every other context and the harness',
      async () => {
        const session = createSession('main');
        harness.pluginContextFor('acme').provideMethods({ getSession: async () => session } satisfies AcmeMethods);
        expect(await harness.pluginContextFor('acme-user').methods.acme.getSession()).toBe(session);
        expect(await harness.methods.acme.getSession()).toBe(session);
      },
    );

    it(
      'refuses a second provideMethods of the same plugin',
      () => {
        const context = harness.pluginContextFor('acme');
        context.provideMethods({});
        expect(() => context.provideMethods({})).toThrowError(expect.objectContaining({ name: 'MethodsAlreadyProvidedError' }));
      },
    );
  },
);
