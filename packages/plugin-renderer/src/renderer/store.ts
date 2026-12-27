import {
  batch,
  createSignal,
} from 'solid-js';
import {
  createStore,
  produce,
} from 'solid-js/store';
import type {
  ChannelsState,
  LayersState,
  LayoutsState,
  OutputsState,
  StateSyncPayload,
} from '@catode/catode/wire';

export type AppState = {
  connected: boolean;
  channels: ChannelsState;
  outputs: OutputsState;
  layouts: LayoutsState;
  layers: LayersState;
  refreshTicks: Record<string, number>;
};

const initial: AppState = {
  connected: false,
  channels: {},
  outputs: {},
  layouts: {},
  layers: {},
  refreshTicks: {},
};

const [
  state,
  setState,
] = createStore<AppState>(initial);

/** Every slice the gateway sent last, by name: what a layer's page is given the slices it follows from. */
const [
  syncedState,
  setSyncedState,
] = createSignal<Record<string, unknown>>({});

export {
  state,
  syncedState,
};

export function setConnected(connected: boolean): void {
  setState(
    'connected',
    connected,
  );
}

export function applyStateSync(payload: StateSyncPayload): void {
  batch(() => {
    setSyncedState(payload);
    setState(produce((draft) => {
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
        draft.layers,
        payload.layers,
      );
    }));
  });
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
