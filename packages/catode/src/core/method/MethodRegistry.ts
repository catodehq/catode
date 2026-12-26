import { createError } from '@/lib/errors';
import type {
  MethodSet,
  PluginMethods,
} from './types';

export class MethodRegistry {
  readonly byPlugin = Object.create(null) as PluginMethods;

  reserve(plugin: string): void {
    if (Object.hasOwn(
      this.byPlugin,
      plugin,
    )) {
      return;
    }
    Object.defineProperty(
      this.byPlugin,
      plugin,
      {
        configurable: true,
        // Comparing, printing or serializing `byPlugin` must not run the getter.
        enumerable: false,
        get: () => {
          throw createError({
            name: 'MethodsNotProvidedError',
            component: 'method',
            message: `Plugin '${plugin}' has provided no methods. A plugin that calls them lists '${plugin}' in its dependencies`,
            metadata: { plugin },
          });
        },
      },
    );
  }

  provide(
    plugin: string,
    methods: MethodSet,
  ): void {
    if (this.hasProvided(plugin)) {
      throw createError({
        name: 'MethodsAlreadyProvidedError',
        component: 'method',
        message: `Plugin '${plugin}' already provided its methods`,
        metadata: { plugin },
      });
    }
    Object.defineProperty(
      this.byPlugin,
      plugin,
      {
        configurable: false,
        enumerable: true,
        writable: false,
        value: Object.freeze({ ...methods }),
      },
    );
  }

  private hasProvided(plugin: string): boolean {
    return Object.getOwnPropertyDescriptor(
      this.byPlugin,
      plugin,
    )?.value !== undefined;
  }
}
