import { version } from '../package.json';
import type { CoreEventMap } from './core/events';

export const VERSION: string = version;

/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/consistent-type-definitions --
   Declaration-merging extension points: plugins augment them via `declare module '@catode/catode'`.
   The maps a client reads too (CommandMap, QueryMap, RendererStateMap) are declared in the wire entry. */
export interface EventMap extends CoreEventMap {}
export interface MethodMap {}
/* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/consistent-type-definitions */

export type {
  CommandArgs,
  CommandArgsParameter,
  CommandMap,
  CommandResult,
  QueryArgsParameter,
  QueryMap,
  RemoteQueryResult,
} from '@catode/catode/wire';

export type {
  CleanupFunction,
  Plugin,
  PluginCheck,
  PluginCheckContext,
  PluginCheckResult,
  PluginContext,
  PluginRoutes,
} from './core/plugin';
export type { Logger } from './core/logger';
export { EventBus } from './core/events';
export type {
  EventBusErrorHandler,
  EventBusObserver,
  EventBusOptions,
  EventHandler,
} from './core/events';
export {
  CommandRegistry,
  createCommand,
} from './core/command';
export type {
  Command,
  CommandDefinition,
  CommandGuard,
} from './core/command';
export {
  QueryRegistry,
  parseQuery,
} from './core/query';
export type {
  PluginQueryApi,
  QueryDefinition,
  QueryDescription,
  QueryRegistryOptions,
} from './core/query';
export { MethodRegistry } from './core/method';
export type { PluginMethods } from './core/method';
export {
  Store,
  createReducer,
  writeFileAtomic,
} from './core/storage';
export type {
  DeepReadonly,
  ReducerHandlers,
  Slice,
  SliceHandle,
  SliceMigration,
  StoreOptions,
} from './core/storage';
export { serveDirectory } from './core/content';
export type {
  ContentRoutes,
  PluginContentApi,
} from './core/content';
export { Settings } from './core/settings';
export type {
  PluginSettingsApi,
  SettingsHandle,
  SettingsOptions,
  SettingsState,
} from './core/settings';
export { Scheduler } from './core/scheduler';
export type {
  PersistenceMode,
  ScheduleOnceByNameOptions,
  ScheduleOnceOptions,
  ScheduledCommand,
  ScheduledTimer,
  SchedulerApi,
  SchedulerOptions,
  SchedulerState,
} from './core/scheduler';
export { PluginManager } from './core/plugin';
export type {
  ManagerContext,
  PluginManagerOptions,
  FailedStart,
  StartPhase,
} from './core/plugin';
export { describeResource } from './core/resource';
export type {
  AllowedDefinitions,
  CollectionDescription,
  ResourceDescription,
  ResourceDescriptor,
  ResourcePage,
  SingletonDescription,
} from './core/resource';
export {
  applyPatch,
  patchSchema,
} from './core/patch';
export type { PatchOf } from './core/patch';
export { defineCollection } from './core/collection';
export type {
  Collection,
  CollectionAdditions,
  CollectionCommands,
  CollectionEvents,
  CollectionOptions,
  RegisteredCollection,
} from './core/collection';
export { parseStrictly } from './core/parseStrictly';

export {
  ROLES,
  ROLE_RANK,
  describeAccess,
  hasRole,
  roleSchema,
} from './core/auth';
export type {
  AccessInfo,
  AuthResult,
  Principal,
  Role,
} from './core/auth';
export {
  Authenticator,
  httpAuthnRequest,
  wsAuthnRequest,
} from './core/authn';
export type {
  AuthnHandler,
  AuthnRequest,
} from './core/authn';
export { Authorizer } from './core/authz';
export type {
  AuthorizerOptions,
  AuthzDecision,
  Operation,
} from './core/authz';

export { runCli } from './cli';
export type {
  RunCliOptions,
  Tool,
  ToolContext,
  ToolService,
} from './cli';
export {
  createApp,
} from './createApp';
export type {
  App,
  CreateAppOptions,
} from './createApp';
export { defaultPlugins } from './defaultPlugins';
export { loadInstalledPlugins } from './core/installedPlugins';
export type {
  LoadInstalledPluginsOptions,
  PluginLoadFailure,
} from './core/installedPlugins';
export type {
  Channel,
  ChannelDefinition,
  ProvideChannelsOptions,
} from './plugins/channels';
export {
  providedBy,
  replaceProvided,
  uniqueNames,
} from './core/provided';
export type {
  Layer,
  LayerDefinition,
  LayerLevel,
} from './plugins/layers';
export type {
  Address,
  AddressDefinition,
} from './plugins/addresses';
export {
  gatewayClient,
  resourceCliTools,
} from './plugins/rest-api';
export type {
  GatewayClient,
  GatewayClientOptions,
  GatewayRequest,
  GatewayResult,
} from './plugins/rest-api';
export {
  formatDoctor,
  runDoctor,
} from './tools';
export type {
  DoctorCheck,
  DoctorOptions,
  DoctorResult,
  DoctorStatus,
} from './tools';
export type {
  ServiceHost,
  Systemd,
} from './core/service';
export { Config } from './core/config';
export type { ConfigOptions } from './core/config';
export { loadConfigRaw } from './core/config';
export type {
  CoreConfig,
  LoadConfigOptions,
  LogLevel,
} from './core/config';
export { createLogger } from './core/logger';
export type {
  CreateLoggerOptions,
  LoggerOptions,
} from './core/logger';

export {
  createError,
  ensureAppError,
  isAppError,
  plainMessage,
} from './lib/errors';
export {
  describeIssues,
  issueMessage,
  setIntervalEvery,
  setTimeoutAt,
} from './core/utils';
export type {
  AppError,
  ErrorComponent,
  ErrorKind,
  ErrorName,
} from './lib/errors';

export {
  channelNameSchema,
  nameSchema,
  channelRefSchema,
  delayInputFields,
  variablesSchema,
  areaNameSchema,
  durationMs,
  intervalSchema,
  layoutNameSchema,
  rendererNameSchema,
  resolveDelayMs,
  outputNameSchema,
  withDelay,
  withOptionalDelay,
} from './schemas';
export type { DelayInput } from './schemas';

export { z } from './core/zod';
export type {
  ZodObject,
  ZodRawShape,
  ZodSchema,
  ZodType,
} from './core/zod';

export { ignoreRequestBodies } from './core/http';
export type {
  HttpReply,
  HttpRequest,
  HttpServer,
} from './core/http';
export type {
  Argv,
  Arguments,
} from 'yargs';
