export type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: JsonSchema | boolean;
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  minimum?: number;
  maximum?: number;
  examples?: unknown[];
};

export type Role = 'viewer' | 'operator' | 'admin';

export type ReferenceSlice = {
  name: string;
  persistent: boolean;
  sentToRenderers: boolean;
};

export type ReferencePlugin = {
  name: string;
  dependencies: string[];
  slices: ReferenceSlice[];
  commands: string[];
  queries: string[];
  methods: string[];
  tools: {
    name: string;
    description: string;
  }[];
  resources: {
    name: string;
    description?: string;
  }[];
};

export type ReferenceCommand = {
  name: string;
  /** `core` when no plugin owns it. */
  plugin: string;
  role: Role;
  description?: string;
  schema: JsonSchema;
};

export type ReferenceQuery = ReferenceCommand & { slices: string[] };

export type ReferenceEvent = {
  name: string;
  /** `core` when no plugin owns it. */
  plugin: string;
  /** A TypeScript type. Left out when the event has no payload. */
  payload?: string;
};

export type Reference = {
  version: string;
  plugins: ReferencePlugin[];
  commands: ReferenceCommand[];
  queries: ReferenceQuery[];
  events: ReferenceEvent[];
  separatePlugins: {
    name: string;
    package: string;
    config: JsonSchema;
  }[];
  config: JsonSchema;
  settings: Record<string, JsonSchema>;
};
