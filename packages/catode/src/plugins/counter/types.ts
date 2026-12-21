export type CounterState = {
  count: number;
  lastIncrementAt: number | null;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'counter:incremented': { by: number };
    'counter:reset': void;
  }
}

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'counter:increment': { by?: number };
    'counter:reset': Record<string, never>;
  }
}
