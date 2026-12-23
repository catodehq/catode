import type { WSMessage as BridgeMessage } from '@/plugins/renderer-bridge';

export type {
  AccessInfo,
  Role,
} from '@/core/auth';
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
  Area,
  Layout,
  LayoutInput,
  LayoutPatch,
  LayoutsState,
} from '@/plugins/layouts';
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
   Declaration-merging extension point, like EventMap / CommandMap. */
/** Slice name → state, for every slice a plugin lists in `rendererSlices`. Plugins augment it via `declare module '@catode/catode/wire'`. */
export interface RendererStateMap {}
/* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/consistent-type-definitions */

export type StateSyncPayload = { [K in keyof RendererStateMap]: RendererStateMap[K] };

export type WSMessage = BridgeMessage<StateSyncPayload>;
