import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';

export type CounterState = { count: number };

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'counter:incremented': { by: number };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'counter:increment': { args: { by?: number } };
  }
}

// A plugin with one slice, one command and one setting, for tests that need a command with a visible effect.
export const counterPlugin: Plugin = {
  name: 'counter',

  onRegister(context) {
    context.store.register<CounterState>({
      name: 'counter',
      initialState: { count: 0 },
      persistent: false,
      reducer: createReducer<CounterState>({
        'counter:incremented': (
          state,
          { by },
        ) => {
          state.count += by;
        },
      }),
    });

    context.settings.register(z.object({ incrementBy: z.number().int().min(1).default(1) }));

    context.commands.register({
      name: 'counter:increment',
      description: 'Increase the counter, default by 1',
      schema: z.object({ by: z.number().int().default(1) }),
      handler: ({ by }) => {
        context.bus.emit(
          'counter:incremented',
          { by },
        );
      },
    });
  },
};
