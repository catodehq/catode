import type { ZodType } from 'zod';
import type { Role } from '@/core/auth';

export type ResourceDescriptor = CollectionResource | SingletonResource;

type ResourceBase = {
  name: string;
  slice: string;
  description?: string;
  readRole?: Role;
};

export type CollectionResource = ResourceBase & {
  kind?: 'collection';
  key: string;
  keySchema?: ZodType;
  commands?: {
    create?: string;
    update?: string;
    delete?: string;
  };
  /** The delete command takes `force: true` to run past its guards. Transports offer it (`?force=true`, `--force`). */
  forceDelete?: boolean;
  bodySchema?: {
    create?: ZodType;
    update?: ZodType;
  };
};

export type SingletonResource = ResourceBase & {
  kind: 'singleton';
};
