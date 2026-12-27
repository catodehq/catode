import {
  apiBaseUrl,
  request,
  requestBlob,
} from '@/api/client';
import type {
  Channel,
  Cron,
  DeviceInfo,
  HostInfo,
  Layout,
  LayoutInput,
  LayoutPatch,
  LockState,
  ManagedChannel,
  ManagedChannelInput,
  ManagedChannelPatch,
  Notification,
  NotificationInput,
  PluginSettings,
  ResourceDescription,
  OutputChannelBody,
  OutputEntry,
  SettingsResponse,
  Script,
  ScriptInput,
  ScriptPatch,
  ScriptRun,
  Webhook,
} from '@/api/types';
import type {
  CommandArgs,
  CommandMap,
  CommandResult,
} from '@catode/catode/wire';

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

async function execute<K extends keyof CommandMap>(envelope: Record<K, CommandArgs<K>>): Promise<CommandResult<K>> {
  const { result } = await request<{ result: CommandResult<K> }>(
    'POST',
    '/commands',
    envelope,
  );
  return result;
}

export const commands = { execute };

export const channels = {
  list: (): Promise<Channel[]> => request(
    'GET',
    '/channels',
  ),
};

export const managedChannels = {
  create: (channel: ManagedChannelInput): Promise<ManagedChannel> => request(
    'POST',
    '/managed-channels',
    channel,
  ),
  update: (
    name: string,
    patch: ManagedChannelPatch,
  ): Promise<ManagedChannel> => request(
    'PATCH',
    `/managed-channels/${encode(name)}`,
    patch,
  ),
  remove: (
    name: string,
    force = false,
  ): Promise<void> => request(
    'DELETE',
    `/managed-channels/${encode(name)}${force ? '?force=true' : ''}`,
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
  refresh: (name: string) => commands.execute({ 'outputs:refresh': { output: name } }),
  cancelFlash: (name: string) => commands.execute({ 'outputs:cancel-flash': { output: name } }),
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

export type Entry = Record<string, unknown>;

export const resources = {
  describe: (): Promise<ResourceDescription[]> => request(
    'GET',
    '/resources',
  ),
};

/** The REST routes every collection resource has, for one that is only known by name. */
export const entries = (resource: string) => {
  const actionPath = (
    key: string,
    action: string,
  ): string => `/${resource}/${encode(key)}/${action}`;
  return {
    list: (): Promise<Entry[]> => request(
      'GET',
      `/${resource}`,
    ),
    create: (entry: Entry): Promise<Entry> => request(
      'POST',
      `/${resource}`,
      entry,
    ),
    update: (
      key: string,
      patch: Entry,
    ): Promise<Entry> => request(
      'PATCH',
      `/${resource}/${encode(key)}`,
      patch,
    ),
    remove: (
      key: string,
      force = false,
    ): Promise<void> => request(
      'DELETE',
      `/${resource}/${encode(key)}${force ? '?force=true' : ''}`,
    ),
    run: (
      key: string,
      action: string,
    ): Promise<{ ok: true;
      result?: unknown; }> => request(
      'POST',
      actionPath(
        key,
        action,
      ),
    ),
    actionUrl: (
      key: string,
      action: string,
    ): string => `${apiBaseUrl()}${actionPath(
      key,
      action,
    )}`,
  };
};

export const cron = {
  list: (): Promise<Cron[]> => request(
    'GET',
    '/cron',
  ),
  fire: (name: string) => entries('cron').run(
    name,
    'fire',
  ),
};

export const scripts = {
  list: (): Promise<Script[]> => request(
    'GET',
    '/scripts',
  ),
  create: (script: ScriptInput): Promise<Script> => request(
    'POST',
    '/scripts',
    script,
  ),
  update: (
    name: string,
    patch: ScriptPatch,
  ): Promise<Script> => request(
    'PATCH',
    `/scripts/${encode(name)}`,
    patch,
  ),
  remove: (name: string): Promise<void> => request(
    'DELETE',
    `/scripts/${encode(name)}`,
  ),
  runs: (): Promise<ScriptRun[]> => request(
    'GET',
    '/script-runs',
  ),
  run: (name: string) => commands.execute({ 'scripts:run': { name } }),
  stop: (name: string) => commands.execute({ 'scripts:stop': { name } }),
};

export const webhooks = {
  list: (): Promise<Webhook[]> => request(
    'GET',
    '/webhooks',
  ),
  trigger: (name: string) => entries('webhooks').run(
    name,
    'trigger',
  ),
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
  capture: () => commands.execute({ 'screenshots:capture': {} }),
  image: (id: string): Promise<Blob> => requestBlob(`/screenshots/${encode(id)}`),
};

export const lock = {
  get: (): Promise<LockState> => request(
    'GET',
    '/lock',
  ),
  lock: (delay?: { duration: string } | { until: string }) => commands.execute({ lock: delay ?? {} }),
  unlock: () => commands.execute({ unlock: {} }),
};

export const notifications = {
  list: (): Promise<Notification[]> => request(
    'GET',
    '/notifications',
  ),
  cancel: (id: string): Promise<void> => request(
    'DELETE',
    `/notifications/${encode(id)}`,
  ),
  show: (input: NotificationInput) => commands.execute({ 'notifications:show': input }),
};
