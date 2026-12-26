import { createError } from '@/lib/errors';
import type {
  PersistentSlice,
  SliceMigration,
} from './types';

type Envelope = {
  version: number;
  state: unknown;
};

export type RestoredSnapshot = {
  state: unknown;
  storedVersion: number;
};

export function sliceVersion(migrations: readonly SliceMigration[] | undefined): number {
  return (migrations?.length ?? 0) + 1;
}

/** Version 1 is stored as the state itself, so files written before migrations existed stay readable. */
export function toStored(
  version: number,
  state: unknown,
): unknown {
  if (version === 1) {
    return state;
  }
  return {
    version,
    state,
  };
}

function readEnvelope(stored: unknown): Envelope | null {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
    return null;
  }
  if (Object.keys(stored).length !== 2 || !('version' in stored) || !('state' in stored)) {
    return null;
  }
  const { version } = stored;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 2) {
    return null;
  }
  return {
    version,
    state: stored.state,
  };
}

function unversioned(stored: unknown): Envelope {
  return {
    version: 1,
    state: stored,
  };
}

function migrate(
  definition: PersistentSlice<unknown>,
  path: string,
  stored: Envelope,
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
  const version = sliceVersion(definition.migrations);
  const envelope = readEnvelope(stored);
  const read = version > 1 && envelope !== null
    ? envelope
    : unversioned(stored);
  const rejection = (
    name: string,
    storedVersion: number,
    message: string,
    cause?: unknown,
  ) => createError({
    name,
    component: 'store',
    message,
    cause,
    metadata: {
      slice: definition.name,
      path,
      storedVersion,
      sliceVersion: version,
    },
  });
  const newerVersion = (
    storedVersion: number,
    cause?: unknown,
  ) => rejection(
    'SnapshotVersionNewerError',
    storedVersion,
    `Snapshot at '${path}' is version ${storedVersion} and slice '${definition.name}' is at version ${version}`,
    cause,
  );

  if (read.version > version) {
    throw newerVersion(read.version);
  }
  const parsed = definition.stateSchema.safeParse(migrate(
    definition,
    path,
    read,
  ));
  if (parsed.success) {
    return {
      state: parsed.data,
      storedVersion: read.version,
    };
  }
  if (read.version < version) {
    throw rejection(
      'SnapshotMigrationInvalidError',
      read.version,
      `Snapshot at '${path}', migrated from version ${read.version} to ${version}, does not match the schema of slice '${definition.name}'`,
      parsed.error,
    );
  }
  if (version === 1 && envelope !== null) {
    throw newerVersion(
      envelope.version,
      parsed.error,
    );
  }
  throw rejection(
    'SnapshotInvalidError',
    read.version,
    `Snapshot at '${path}' does not match the schema of slice '${definition.name}'`,
    parsed.error,
  );
}
