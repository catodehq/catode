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
  return definition.version ?? 1;
}

function migratedVersions(definition: Slice<unknown>): number[] {
  return Object.keys(definition.migrations ?? {}).map(Number).sort((
    a,
    b,
  ) => a - b);
}

function oldestReadableVersion(definition: Slice<unknown>): number {
  return migratedVersions(definition)[0] ?? sliceVersion(definition);
}

export function assertSliceVersions(definition: PersistentSlice<unknown>): void {
  const version = sliceVersion(definition);
  const migrated = migratedVersions(definition);
  const metadata = {
    slice: definition.name,
    version,
    migrations: migrated,
  };
  if (!Number.isInteger(version) || version < 1) {
    throw createError({
      name: 'SliceVersionInvalidError',
      component: 'store',
      message: `Slice '${definition.name}' declares version ${version}: a version is a whole number from 1`,
      metadata,
    });
  }
  const first = migrated[0] ?? version;
  const isRunUpToVersion = Number.isInteger(first)
    && first >= 1
    && migrated.every((
      from,
      index,
    ) => from === first + index)
    && first + migrated.length === version;
  if (!isRunUpToVersion) {
    throw createError({
      name: 'SliceMigrationsInvalidError',
      component: 'store',
      message: `Slice '${definition.name}' is at version ${version} and has migrations from the versions ${migrated.join(', ')}: they must be a run without gaps that ends at ${version - 1}`,
      metadata,
    });
  }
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
  const target = sliceVersion(definition);
  let { state } = stored;
  for (let fromVersion = stored.version; fromVersion < target; fromVersion += 1) {
    try {
      state = definition.migrations![fromVersion]!(state);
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
  const oldestReadable = oldestReadableVersion(definition);
  if (versions.storedVersion < oldestReadable) {
    throw createError({
      name: 'SnapshotVersionTooOldError',
      component: 'store',
      message: `Snapshot at '${path}' is version ${versions.storedVersion}; slice '${definition.name}' is at version ${versions.sliceVersion} and has no migration from a version below ${oldestReadable}`,
      metadata: {
        ...metadata,
        oldestReadableVersion: oldestReadable,
      },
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
