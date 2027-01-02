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
  /** Commands that act on one entry, keyed by the name transports offer them under (`fire`). Each is called with the entry's key and nothing else. The key is passed as the argument named like `key` when the command has one, else as the only argument the command requires; a resource with a command that needs more is not mounted. */
  actions?: Record<string, string>;
  /**
   * Fields that an entry gets when it is read, keyed by the field's name (`address`). Each is a query that is
   * called with the entry's key and nothing else, as an action's command is, and what it answers is the
   * field's value; a query that answers nothing leaves the field out. A caller gets the fields whose queries
   * it may read. A computed field is never stored and is no part of what create and update take.
   */
  computed?: Record<string, string>;
  /** Asks a client that draws pages (the web UI) for a list and a form of this resource, built from the schemas of its commands. */
  page?: ResourcePage;
  /** Only when what a caller may send differs from what the command takes. Left out, the create body is the create command's arguments and the update body the `patch` of the update command's. */
  bodySchema?: {
    create?: ZodType;
    update?: ZodType;
  };
};

export type SingletonResource = ResourceBase & {
  kind: 'singleton';
};

export type ResourcePage = {
  /** The page's name in a navigation and as a heading: `Webhooks`. */
  label: string;
  /** One entry, in lower case, as in "New webhook". */
  noun: string;
  /** A Material Symbols name. A client that does not draw icons ignores it. */
  icon?: string;
  /** A field of an entry whose value a list shows under the entry's key. */
  text?: string;
  /** Fields of an entry that a list shows as badges, in this order: a boolean as the field's title or "not <title>", any other value as it is. */
  badges?: string[];
};

export type JsonSchema = Record<string, unknown>;

type DescriptionBase = {
  name: string;
  plugin: string;
  slice: string;
  description?: string;
};

export type SingletonDescription = DescriptionBase & {
  kind: 'singleton';
};

/** A collection as a client is told about it. An operation is listed when the resource has it and the caller may run it. */
export type CollectionDescription = DescriptionBase & {
  kind: 'collection';
  key: string;
  create?: { schema: JsonSchema };
  update?: { schema: JsonSchema };
  delete?: { force: boolean };
  actions: {
    name: string;
    description?: string;
  }[];
  /** The computed fields the caller gets with an entry. `slices` are the slices a field's value depends on, besides the resource's own. */
  computed: {
    name: string;
    description?: string;
    slices: readonly string[];
  }[];
  page?: ResourcePage;
};

export type ResourceDescription = CollectionDescription | SingletonDescription;
