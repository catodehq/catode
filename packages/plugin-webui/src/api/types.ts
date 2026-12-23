import type {
  AccessInfo,
  ScreenshotEntry,
  OutputState,
} from '@catode/catode/wire';

export type {
  AccessInfo,
  Area,
  Channel,
  Cron,
  CronInput,
  CronPatch,
  HostInfoState as HostInfo,
  Layout,
  LayoutInput,
  LayoutPatch,
  LockState,
  ManagedChannel,
  ManagedChannelInput,
  ManagedChannelPatch,
  Notification,
  NotificationInput,
  NotificationSeverity,
  Script,
  ScriptInput,
  ScriptPatch,
  ScriptRun,
  Webhook,
  WebhookInput,
  WebhookPatch,
} from '@catode/catode/wire';

// Everything below is a shape the REST layer builds itself; the service has no named type for it.

type NetworkAddress = {
  family: string;
  address: string;
  netmask: string;
  mac: string;
  cidr: string | null;
};

export type DeviceInfo = {
  name: string;
  version: string;
  hostname: string;
  uptime: number;
  networks: Record<string, NetworkAddress[]>;
  access: AccessInfo;
};

export type OutputEntry = OutputState & { name: string };

export type OutputChannelBody
  = | { channel: null }
    | { channel: string;
      env?: Record<string, unknown>; }
      | { channel: string;
        env?: Record<string, unknown>;
        duration: string; }
        | { channel: string;
          env?: Record<string, unknown>;
          until: string; };

export type CommandEnvelope = Record<string, unknown>;

export type SettingsResponse = {
  values: Record<string, Record<string, unknown> | undefined>;
  schemas: Record<string, unknown>;
};

export type PluginSettings = {
  name: string;
  values: Record<string, unknown>;
  schema: unknown;
};

export type ApiIssue = {
  in: string;
  path: string[];
  message: string;
};

export type ApiErrorEnvelope = {
  error: {
    name: string;
    code: string;
    message: string;
    statusCode: number;
    issues?: ApiIssue[];
  };
};

export type Screenshot = Omit<ScreenshotEntry, 'path' | 'thumbPath'> & {
  url: string;
  thumbUrl: string;
};
