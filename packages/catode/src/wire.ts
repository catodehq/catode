import type { WSMessage as BridgeMessage } from '@/plugins/renderer-bridge';

export type {
  AccessInfo,
  Role,
} from '@/core/auth';
export type { QueryDescription } from '@/core/query';
export type {
  CollectionDescription,
  ResourceDescription,
  ResourcePage,
  SingletonDescription,
} from '@/core/resource';
export type { AccessClient } from '@/plugins/auth';
export type {
  Certificate,
  CertsState,
} from '@/plugins/certs';
export type {
  Channel,
  ChannelsState,
} from '@/plugins/channels';
export type {
  Cron,
  CronInput,
  CronPatch,
  CronsState,
} from '@/plugins/cron';
export type { HostInfoState } from '@/plugins/host-info';
export type {
  Address,
  AddressesState,
} from '@/plugins/addresses';
export type {
  Area,
  Layout,
  LayoutInput,
  LayoutPatch,
  LayoutsState,
} from '@/plugins/layouts';
export type {
  Layer,
  LayerLevel,
  LayerPageMessage,
  LayersState,
} from '@/plugins/layers';
export type { LockState } from '@/plugins/lock';
export type {
  ManagedChannel,
  ManagedChannelInput,
  ManagedChannelPatch,
} from '@/plugins/managed-channels';
export type {
  Notification,
  NotificationInput,
  NotificationSeverity,
  NotificationsState,
} from '@/plugins/notifications';
export type { WSClientMessage } from '@/plugins/renderer-bridge';
export type {
  Script,
  ScriptInput,
  ScriptPatch,
  ScriptRun,
} from '@/plugins/scripts';
export type { ScreenshotEntry } from '@/plugins/screenshots';
export type {
  OutputState,
  OutputsState,
} from '@/plugins/outputs';
export type {
  Webhook,
  WebhookInput,
  WebhookPatch,
  WebhooksState,
} from '@/plugins/webhooks';

/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/consistent-type-definitions --
   Declaration-merging extension points. Plugins augment them via `declare module '@catode/catode/wire'`.
   They are declared here, not in the main entry, because clients need them. */
/** Slice name → state, for every slice a plugin lists in `rendererSlices`. */
export interface RendererStateMap {}
/** One entry per command: `{ args }`, plus `result` when its handler returns a value. `args` as a caller passes them (`z.input`, not `z.infer`, so a field with a default is optional). */
export interface CommandMap {}
/** One entry per query: `{ args, result }`, `args` as a caller passes them (`z.input`). */
export interface QueryMap {}
/* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/consistent-type-definitions */

export type CommandArgs<N extends keyof CommandMap> = N extends keyof CommandMap
  ? (CommandMap[N] extends { args: infer A } ? A : never)
  : never;

/** What `execute` resolves with: the entry's `result`, `void` when it declares none. */
export type CommandResult<N extends keyof CommandMap> = N extends keyof CommandMap
  ? (CommandMap[N] extends { result: infer R } ? R : void)
  : never;

/** What follows a command's name in a call: its args, which may be left out when every field of them may. */
export type CommandArgsParameter<N extends keyof CommandMap> = Record<string, never> extends CommandArgs<N>
  ? [args?: CommandArgs<N>]
  : [args: CommandArgs<N>];

/** What follows a query's name in a call: its args, which may be left out when every field of them may. */
export type QueryArgsParameter<N extends keyof QueryMap> = Record<string, never> extends QueryMap[N]['args']
  ? [args?: QueryMap[N]['args']]
  : [args: QueryMap[N]['args']];

/** A query's result as a transport delivers it. JSON has no `undefined`, so `null` arrives in its place. */
export type RemoteQueryResult<N extends keyof QueryMap> = undefined extends QueryMap[N]['result']
  ? Exclude<QueryMap[N]['result'], undefined> | null
  : QueryMap[N]['result'];

export type StateSyncPayload = { [K in keyof RendererStateMap]: RendererStateMap[K] };

export type WSMessage = BridgeMessage<StateSyncPayload>;
