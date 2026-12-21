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
  bodySchema?: {
    create?: ZodType;
    update?: ZodType;
  };
};

export type SingletonResource = ResourceBase & {
  kind: 'singleton';
};
