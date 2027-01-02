import type { Tool } from '@/cli';
import type { Authenticator } from '@/core/authn';
import type { Authorizer } from '@/core/authz';
import type { CommandRegistry } from '@/core/command';
import type { PluginContentApi } from '@/core/content';
import type { EventBus } from '@/core/events';
import type { HttpServer } from '@/core/http';
import type { Logger } from '@/core/logger';
import type { PluginMethods } from '@/core/method';
import type { PluginQueryApi } from '@/core/query';
import type { ResourceDescriptor } from '@/core/resource';
import type { SchedulerApi } from '@/core/scheduler';
import type { PluginSettingsApi } from '@/core/settings';
import type { Store } from '@/core/storage';
import type { ZodType } from '@/core/zod';
import type {
  AppError,
  ErrorKind,
  ErrorName,
} from '@/lib/errors';
import type { RendererStateMap } from '@catode/catode/wire';

export type CleanupFunction = () => void | Promise<void>;

export type PluginCreateError = (spec: {
  name: ErrorName;
  kind?: ErrorKind;
  message: string;
  cause?: unknown;
  metadata?: Record<string, unknown>;
}) => AppError;

export type PluginContext<S = unknown> = {
  pluginName: string;
  bus: EventBus;
  store: Store;
  logger: Logger;
  config: S;
  commands: CommandRegistry;
  queries: PluginQueryApi;
  /** The functions other plugins provide, by plugin name: `context.methods.acme.getSession()`. They run inside the gateway process only; no transport offers them and no call is authorized. A plugin that calls them lists the provider in `dependencies`. */
  methods: PluginMethods;
  /** Offers this plugin's functions to the other plugins as `context.methods.<this plugin's name>`. Once, in `onRegister`. */
  provideMethods: <M extends { [K in keyof M]: (...args: never[]) => unknown }>(methods: M) => void;
  authn: Authenticator;
  authz: Authorizer;
  settings: PluginSettingsApi;
  scheduler: SchedulerApi;
  content: PluginContentApi;
  createError: PluginCreateError;
  plugins: readonly Plugin[];
  /** Every plugin's `httpRoutes`, each bound to the context of its own plugin. For the transport that serves them. */
  pluginRoutes: readonly PluginRoutes[];
  dataDir: string;
  deviceName: string;
  /** The labels of this gateway, from the config: what it can be selected by among many gateways. */
  labels: readonly string[];
  onCleanup: (fn: CleanupFunction) => void;
};

export type PluginRoutes = {
  plugin: string;
  mount: (app: HttpServer) => void | Promise<void>;
};

export type PluginCheckResult = {
  status: 'pass' | 'warn' | 'fail';
  message?: string;
};

/** The part of the plugin context that exists when `catode doctor` runs: it does not start the app, so there is no store, no bus and no running transport. */
export type PluginCheckContext<S = unknown> = Pick<PluginContext<S>, 'config' | 'dataDir' | 'deviceName' | 'logger'>;

export type PluginCheck<S = unknown> = {
  /** Short kebab-case label, unique within the plugin. `catode doctor` prints it beside the plugin's name. */
  name: string;
  run(context: PluginCheckContext<S>): PluginCheckResult | Promise<PluginCheckResult>;
};

export type Plugin<S = unknown> = {
  name: string;
  configSchema?: ZodType<S>;
  /** Run by `catode doctor` once the config is valid: `fail` makes it exit 1, `warn` does not. */
  checks?: PluginCheck<S>[];
  dependencies?: string[];
  tools?: Tool[];
  resources?: ResourceDescriptor[];
  /** Slices this plugin owns that connected renderers receive; each needs a `RendererStateMap` entry. Unlisted slices stay on the service. */
  rendererSlices?: (keyof RendererStateMap)[];
  /** Routes of the REST API that a resource cannot describe. `app` is a scope served at `/api/v1/<plugin name>`: a path is written relative to it, and a hook added here applies to these routes only. `context` is this plugin's own. */
  httpRoutes?(app: HttpServer, context: PluginContext<S>): void | Promise<void>;
  onRegister?(context: PluginContext<S>): void | Promise<void>;
  onStart?(context: PluginContext<S>): void | Promise<void>;
  onStop?(context: PluginContext<S>): void | Promise<void>;
};
