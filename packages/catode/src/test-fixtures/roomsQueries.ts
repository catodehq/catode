import { createReducer } from '@/core/storage';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';

export type RoomsState = Record<string, { floor: number }>;

/** A `rooms` slice (attic on floor 3, cellar on floor 0) with two queries over it. */
export function registerRoomsQueries(harness: TestHarness): void {
  harness.store.register<RoomsState>({
    name: 'rooms',
    initialState: {
      attic: { floor: 3 },
      cellar: { floor: 0 },
    },
    persistent: false,
    reducer: createReducer<RoomsState>({}),
  });
  harness.queries.register({
    name: 'rooms:on-floor',
    slices: ['rooms'],
    schema: z.object({ floor: z.number().int().default(0) }),
    select: (
      { rooms }: { rooms: RoomsState },
      { floor },
    ) => Object.keys(rooms).filter((name) => rooms[name]!.floor === floor),
  });
  harness.queries.register({
    name: 'rooms:floor-of',
    slices: ['rooms'],
    schema: z.object({ name: z.string() }),
    select: (
      { rooms }: { rooms: RoomsState },
      { name },
    ) => rooms[name]?.floor,
  });
}
