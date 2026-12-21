export type EventHandler<P> = (payload: P) => void | Promise<void>;

export type CoreEventMap = {
  'settings:changed': {
    plugin: string;
    previous: unknown;
    next: unknown;
  };
};
