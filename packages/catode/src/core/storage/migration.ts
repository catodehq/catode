import { isPlainObject } from '@/core/utils';
import { createError } from '@/lib/errors';
import type {
  PersistentSlice,
  Slice,
} from './types';

type Versioned = {
  version: number;
  state: unknown;
};

export type RestoredSnapshot = {
  state: unknown;
  storedVersion: number;
  sliceVersion: number;
};

function sliceVersion(definition: Slice<unknown>): number {
  return (definition.migrations?.length ?? 0) + 1;
}

/** Version 1 is stored as the state itself, so files written before migrations existed stay readable. */
export function toStored(
  definition: Slice<unknown>,
  state: unknown,
): unknown {
  const version = sliceVersion(definition);
  if (version === 1) {
    return state;
  }
  return {
    version,
    state,
  };
}

function fromStored(stored: unknown): Versioned {
  if (
    isPlainObject(stored)
    && Object.keys(stored).length === 2
    && 'state' in stored
    && typeof stored.version === 'number'
    && Number.isInteger(stored.version)
    && stored.version >= 2
  ) {
    return {
      version: stored.version,
      state: stored.state,
    };
  }
  return {
    version: 1,
    state: stored,
  };
}

function migrate(
  definition: PersistentSlice<unknown>,
  path: string,
  stored: Versioned,
): unknown {
  const remaining = (definition.migrations ?? []).slice(stored.version - 1);
  let { state } = stored;
  for (const [
    offset,
    migration,
  ] of remaining.entries()) {
    const fromVersion = stored.version + offset;
    try {
      state = migration(state);
    } catch (error) {
      throw createError({
        name: 'SnapshotMigrationFailedError',
        component: 'store',
        message: `Migration of slice '${definition.name}' from version ${fromVersion} to ${fromVersion + 1} threw for the snapshot at '${path}'`,
        cause: error,
        metadata: {
          slice: definition.name,
          path,
          storedVersion: stored.version,
          fromVersion,
        },
      });
    }
  }
  return state;
}

export function restoreSnapshot(
  definition: PersistentSlice<unknown>,
  path: string,
  stored: unknown,
): RestoredSnapshot {
  const read = fromStored(stored);
  const versions = {
    storedVersion: read.version,
    sliceVersion: sliceVersion(definition),
  };
  const metadata = {
    slice: definition.name,
    path,
    ...versions,
  };
  if (versions.storedVersion > versions.sliceVersion) {
    throw createError({
      name: 'SnapshotVersionNewerError',
      component: 'store',
      message: `Snapshot at '${path}' is version ${versions.storedVersion} and slice '${definition.name}' is at version ${versions.sliceVersion}`,
      metadata,
    });
  }
  const parsed = definition.stateSchema.safeParse(migrate(
    definition,
    path,
    read,
  ));
  if (parsed.success) {
    return {
      state: parsed.data,
      ...versions,
    };
  }
  if (versions.storedVersion < versions.sliceVersion) {
    throw createError({
      name: 'SnapshotMigrationInvalidError',
      component: 'store',
      message: `Snapshot at '${path}', migrated from version ${versions.storedVersion} to ${versions.sliceVersion}, does not match the schema of slice '${definition.name}'`,
      cause: parsed.error,
      metadata,
    });
  }
  throw createError({
    name: 'SnapshotInvalidError',
    component: 'store',
    message: `Snapshot at '${path}' does not match the schema of slice '${definition.name}'`,
    cause: parsed.error,
    metadata,
  });
}
