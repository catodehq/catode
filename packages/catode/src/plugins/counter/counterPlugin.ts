import { cmd } from '@/core/command';
import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import type { CounterState } from './types';

const counterStateSchema = z.object({
  count: z.number(),
  lastIncrementAt: z.number().nullable(),
});

const counterSettingsSchema = z.object({
  incrementBy: z.number().int().min(1).default(1).meta({
    title: 'Increment amount',
    description: 'How much to add to the counter on each automatic tick',
  }),
  intervalMs: z.number().int().min(100).default(2000).meta({
    title: 'Tick interval (ms)',
    description: 'Milliseconds between automatic increments',
  }),
});
type CounterSettings = z.infer<typeof counterSettingsSchema>;

export const counterPlugin: Plugin = {
  name: 'counter',

  onRegister(context) {
    const slice = context.store.register<CounterState>({
      name: 'counter',
      initialState: {
        count: 0,
        lastIncrementAt: null,
      },
      persistent: true,
      stateSchema: counterStateSchema,
      reducer: createReducer<CounterState>({
        'counter:incremented': (
          state,
          { by },
        ) => {
          state.count += by;
          state.lastIncrementAt = Date.now();
        },
        'counter:reset': () => ({
          count: 0,
          lastIncrementAt: null,
        }),
      }),
    });

    context.commands.register({
      name: 'counter:increment',
      description: 'Increase the counter, default by 1',
      schema: z.object({ by: z.number().int().default(1) }),
      handler: (args) => {
        context.bus.emit(
          'counter:incremented',
          { by: args.by },
        );
      },
    });

    context.commands.register({
      name: 'counter:reset',
      description: 'Reset the counter to zero',
      schema: z.object({}),
      handler: () => {
        context.bus.emit('counter:reset');
      },
    });

    const unsubscribe = slice.subscribe(
      (state) => state.count,
      (
        next,
        previous,
      ) => {
        context.logger.info(
          {
            count: next,
            previous,
          },
          'counter changed',
        );
      },
    );
    context.onCleanup(unsubscribe);

    context.onCleanup(() => context.logger.info('counter plugin stopped'));
  },

  onStart(context) {
    const slice = context.store.slice<CounterState>('counter');
    const settings = context.settings.register<CounterSettings>(counterSettingsSchema);

    context.logger.info(
      {
        count: slice.get().count,
        settings: settings.get(),
      },
      'counter plugin started',
    );

    const tick = (): void => {
      const { incrementBy } = settings.get();
      void context.commands
        .execute(cmd(
          'counter:increment',
          { by: incrementBy },
        ))
        .catch((error: unknown) => {
          context.logger.error(
            { error },
            'counter timer increment failed',
          );
        });
    };

    let timer = setInterval(
      tick,
      settings.get().intervalMs,
    );

    const unsubscribeInterval = settings.subscribe(
      (state) => state.intervalMs,
      (next) => {
        context.logger.info(
          { intervalMs: next },
          'counter interval changed',
        );
        clearInterval(timer);
        timer = setInterval(
          tick,
          next,
        );
      },
    );
    context.onCleanup(unsubscribeInterval);

    const unsubscribeIncrement = settings.subscribe(
      (state) => state.incrementBy,
      (next) => {
        context.logger.info(
          { incrementBy: next },
          'counter increment changed',
        );
      },
    );
    context.onCleanup(unsubscribeIncrement);

    context.onCleanup(() => clearInterval(timer));
  },
};
