import {
  createStore,
  produce,
} from 'solid-js/store';
import type {
  ChannelsState,
  LayoutsState,
  LockState,
  NotificationsState,
  OutputsState,
  StateSyncPayload,
} from '@catode/catode/wire';

export type AppState = {
  connected: boolean;
  lock: LockState;
  channels: ChannelsState;
  outputs: OutputsState;
  layouts: LayoutsState;
  notifications: NotificationsState;
  refreshTicks: Record<string, number>;
};

const initial: AppState = {
  connected: false,
  lock: { locked: false },
  channels: {},
  outputs: {},
  layouts: {},
  notifications: {},
  refreshTicks: {},
};

const [
  state,
  setState,
] = createStore<AppState>(initial);

export { state };

export function setConnected(connected: boolean): void {
  setState(
    'connected',
    connected,
  );
}

export function applyStateSync(payload: StateSyncPayload): void {
  setState(produce((draft) => {
    updateFields(
      draft.lock as unknown as Record<string, unknown>,
      payload.lock as unknown as Record<string, unknown>,
    );
    syncRecord(
      draft.channels,
      payload.channels,
    );
    syncRecord(
      draft.outputs,
      payload.outputs,
    );
    syncLayouts(
      draft.layouts,
      payload.layouts,
    );
    syncRecord(
      draft.notifications,
      payload.notifications,
    );
  }));
}

export function bumpRefresh(output: string): void {
  setState(
    'refreshTicks',
    produce((ticks) => {
      ticks[output] = (ticks[output] ?? 0) + 1;
    }),
  );
}

function syncRecord<T extends Record<string, unknown>>(
  current: Record<string, T>,
  incoming: Record<string, T>,
): void {
  for (const name of Object.keys(current)) {
    if (!(name in incoming)) {
      delete current[name];
    }
  }
  for (const [
    name,
    incomingEntry,
  ] of Object.entries(incoming)) {
    const existing = current[name];
    if (existing === undefined) {
      current[name] = { ...incomingEntry };
      continue;
    }
    updateFields(
      existing,
      incomingEntry,
    );
  }
}

function syncLayouts(
  current: LayoutsState,
  incoming: LayoutsState,
): void {
  for (const name of Object.keys(current)) {
    if (!(name in incoming)) {
      delete current[name];
    }
  }
  for (const [
    name,
    incomingLayout,
  ] of Object.entries(incoming)) {
    const existing = current[name];
    if (existing === undefined) {
      current[name] = {
        ...incomingLayout,
        areas: { ...incomingLayout.areas },
      };
      continue;
    }
    assignIfChanged(
      existing,
      'visible',
      incomingLayout.visible,
    );
    assignIfChanged(
      existing,
      'order',
      incomingLayout.order,
    );
    syncRecord(
      existing.areas,
      incomingLayout.areas,
    );
  }
}

function updateFields<T extends Record<string, unknown>>(
  target: T,
  source: T,
): void {
  for (const key of Object.keys(target)) {
    if (!(key in source)) {
      delete (target as Record<string, unknown>)[key];
    }
  }
  for (const [
    key,
    value,
  ] of Object.entries(source)) {
    assignIfChanged(
      target,
      key,
      value,
    );
  }
}

function assignIfChanged<T extends Record<string, unknown>>(
  target: T,
  key: string,
  value: unknown,
): void {
  const current = (target as Record<string, unknown>)[key];
  if (deepEqual(
    current,
    value,
  )) {
    return;
  }
  (target as Record<string, unknown>)[key] = value;
}

function deepEqual(
  a: unknown,
  b: unknown,
): boolean {
  if (a === b) {
    return true;
  }
  if (
    typeof a !== 'object'
    || typeof b !== 'object'
    || a === null
    || b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index += 1) {
      if (!deepEqual(
        a[index],
        b[index],
      )) {
        return false;
      }
    }
    return true;
  }
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  if (aKeys.length !== Object.keys(bRecord).length) {
    return false;
  }
  for (const key of aKeys) {
    if (!(key in bRecord)) {
      return false;
    }
    if (!deepEqual(
      aRecord[key],
      bRecord[key],
    )) {
      return false;
    }
  }
  return true;
}
