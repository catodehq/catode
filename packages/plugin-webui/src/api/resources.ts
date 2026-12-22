import {
  apiBaseUrl,
  request,
  requestBlob,
} from '@/api/client';
import type {
  Channel,
  ChannelInput,
  ChannelPatch,
  CommandEnvelope,
  Cron,
  CronInput,
  CronPatch,
  DeviceInfo,
  HostInfo,
  Layout,
  LayoutInput,
  LayoutPatch,
  LockState,
  NotificationInput,
  PluginSettings,
  OutputChannelBody,
  OutputEntry,
  Screenshot,
  SettingsResponse,
  Webhook,
  WebhookInput,
  WebhookPatch,
} from '@/api/types';

const encode = (key: string): string => encodeURIComponent(key);

export const system = {
  info: (): Promise<DeviceInfo> => request(
    'GET',
    '',
  ),
};

export const hostInfo = {
  get: (): Promise<HostInfo> => request(
    'GET',
    '/host-info',
  ),
};

export const commands = {
  execute: (envelope: CommandEnvelope): Promise<{ ok: true }> => request(
    'POST',
    '/commands',
    envelope,
  ),
};

export const channels = {
  list: (): Promise<Channel[]> => request(
    'GET',
    '/channels',
  ),
  get: (name: string): Promise<Channel> => request(
    'GET',
    `/channels/${encode(name)}`,
  ),
  create: (channel: ChannelInput): Promise<Channel> => request(
    'POST',
    '/channels',
    channel,
  ),
  update: (
    name: string,
    patch: ChannelPatch,
  ): Promise<Channel> => request(
    'PATCH',
    `/channels/${encode(name)}`,
    patch,
  ),
  remove: (name: string): Promise<void> => request(
    'DELETE',
    `/channels/${encode(name)}`,
  ),
};

export const outputs = {
  list: (): Promise<OutputEntry[]> => request(
    'GET',
    '/outputs',
  ),
  setChannel: (
    name: string,
    body: OutputChannelBody,
  ): Promise<void> => request(
    'PUT',
    `/outputs/${encode(name)}/channel`,
    body,
  ),
  refresh: (name: string): Promise<unknown> => commands.execute({ 'outputs:refresh': { output: name } }),
  cancelFlash: (name: string): Promise<unknown> => commands.execute({ 'outputs:cancel-flash': { output: name } }),
};

export const layouts = {
  list: (): Promise<Layout[]> => request(
    'GET',
    '/layouts',
  ),
  create: (layout: LayoutInput): Promise<Layout> => request(
    'POST',
    '/layouts',
    layout,
  ),
  update: (
    name: string,
    patch: LayoutPatch,
  ): Promise<Layout> => request(
    'PATCH',
    `/layouts/${encode(name)}`,
    patch,
  ),
  remove: (name: string): Promise<void> => request(
    'DELETE',
    `/layouts/${encode(name)}`,
  ),
};

export const cron = {
  list: (): Promise<Cron[]> => request(
    'GET',
    '/cron',
  ),
  create: (entry: CronInput): Promise<Cron> => request(
    'POST',
    '/cron',
    entry,
  ),
  update: (
    name: string,
    patch: CronPatch,
  ): Promise<Cron> => request(
    'PATCH',
    `/cron/${encode(name)}`,
    patch,
  ),
  remove: (name: string): Promise<void> => request(
    'DELETE',
    `/cron/${encode(name)}`,
  ),
  fire: (name: string): Promise<unknown> => commands.execute({ 'cron:fire': { name } }),
};

export const webhooks = {
  list: (): Promise<Webhook[]> => request(
    'GET',
    '/webhooks',
  ),
  create: (webhook: WebhookInput): Promise<Webhook> => request(
    'POST',
    '/webhooks',
    webhook,
  ),
  update: (
    name: string,
    patch: WebhookPatch,
  ): Promise<Webhook> => request(
    'PATCH',
    `/webhooks/${encode(name)}`,
    patch,
  ),
  remove: (name: string): Promise<void> => request(
    'DELETE',
    `/webhooks/${encode(name)}`,
  ),
  trigger: (name: string): Promise<{ ok: true }> => request(
    'POST',
    `/webhooks/${encode(name)}/trigger`,
  ),
  triggerUrl: (name: string): string => `${apiBaseUrl()}/webhooks/${encode(name)}/trigger`,
};

export const settings = {
  list: async (): Promise<PluginSettings[]> => {
    const response = await request<SettingsResponse>(
      'GET',
      '/settings',
    );
    return Object.keys(response.schemas)
      .sort()
      .map((name) => ({
        name,
        values: response.values[name] ?? {},
        schema: response.schemas[name],
      }));
  },
  patch: (
    plugin: string,
    patch: Record<string, unknown>,
  ): Promise<{ values: SettingsResponse['values'] }> => request(
    'PATCH',
    '/settings',
    { [plugin]: patch },
  ),
};

export const screenshots = {
  list: (): Promise<Screenshot[]> => request(
    'GET',
    '/screenshots',
  ),
  capture: (): Promise<{ ok: true }> => request(
    'POST',
    '/screenshots',
  ),
  // `url` is API-root-relative (`/api/v1/...`); strip the prefix the client adds back.
  image: (entry: Screenshot): Promise<Blob> => requestBlob(entry.url.replace(
    /^\/api\/v1/,
    '',
  )),
};

export const lock = {
  get: (): Promise<LockState> => request(
    'GET',
    '/lock',
  ),
  lock: (delay?: { duration: string } | { until: string }): Promise<unknown> => commands.execute({ lock: delay ?? {} }),
  unlock: (): Promise<unknown> => commands.execute({ unlock: {} }),
};

export const notifications = {
  show: (input: NotificationInput): Promise<unknown> => commands.execute({ 'notifications:show': input }),
};
