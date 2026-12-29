/**
 * The description and the group of each built-in plugin. The rest of the plugins page is
 * generated from the code. The build fails if this list doesn't match the existing plugins.
 */
import { reference } from './index';

type Notes = {
  about: string;
  /** How to enable a plugin that is disabled by default. Completes "To enable it, …". */
  toEnable?: string;
};

export const pluginGroups: {
  label: string;
  plugins: Record<string, Notes>;
}[] = [
  {
    label: 'Content',
    plugins: {
      channels: { about: 'Provides the list of all channels, including channels from other plugins.' },
      'managed-channels': { about: 'Creates, edits and deletes channels. A channel that is in use can only be deleted with `force`.' },
      outputs: { about: 'Assigns channels to outputs and shows flashes.' },
      layouts: { about: 'Manages layouts and their areas.' },
      layers: { about: 'Lets plugins show content on top of the layouts, for example the lock screen.' },
      lock: { about: 'Covers the display with a lock screen. The lock screen can show a channel and can be removed automatically after a duration or at a specific time.' },
      notifications: { about: 'Shows messages on the display. Notifications have a severity and an optional duration.' },
    },
  },
  {
    label: 'Automation',
    plugins: {
      cron: { about: 'Runs commands on a schedule.' },
      scripts: { about: 'Runs sequences of commands, with delays and parallel steps.' },
      webhooks: { about: 'Runs a command when it receives an HTTP request.' },
    },
  },
  {
    label: 'Device',
    plugins: {
      screenshots: { about: 'Takes screenshots of the displays, on request or at a regular interval, and deletes old ones.' },
      'host-info': { about: 'Provides information about the gateway computer: operating system, CPU, memory and network.' },
      addresses: { about: 'Provides the URLs of the gateway, the web UI and other services.' },
      'host-control': {
        about: 'Restarts or shuts down the gateway computer.',
        toEnable: 'configure the shell commands `host-control.reboot` and `host-control.shutdown`',
      },
      services: { about: 'Restarts the Catode services.' },
      'connectivity-check': {
        about: 'Checks the internet connection of the gateway computer and shows a message on the display when it is offline.',
        toEnable: 'set `connectivity-check.every`, for example to `1m`',
      },
      certs: { about: 'Manages self-signed certificates that the renderers accept.' },
    },
  },
  {
    label: 'Access control',
    plugins: {
      auth: {
        about: 'Manages access tokens and roles.',
        toEnable: 'set `auth.enabled` to `true`',
      },
    },
  },
  {
    label: 'Transports',
    plugins: {
      'rest-api': { about: 'Provides the HTTP API for the web UI, the CLI and other clients.' },
      'renderer-bridge': { about: 'Provides the WebSocket server that the renderers connect to.' },
      mqtt: {
        about: 'Receives commands from an MQTT broker and publishes selected state to it.',
        toEnable: 'set `mqtt.enabled` to `true`',
      },
      'dev-http': { about: 'Provides debugging tools for developers. `catode repl` uses it.' },
    },
  },
  {
    label: 'Testing',
    plugins: {
      'mock-renderer': {
        about: 'Simulates a renderer for tests.',
        toEnable: 'set `mock-renderer.enabled` to `true`',
      },
    },
  },
];

const described = pluginGroups.flatMap((group) => Object.keys(group.plugins));
const existing = reference.plugins.map((plugin) => plugin.name);
const undescribed = existing.filter((name) => !described.includes(name));
const gone = described.filter((name) => !existing.includes(name));
if (undescribed.length > 0 || gone.length > 0) {
  throw new Error(`src/reference/pluginNotes.ts doesn't match the plugins. Missing: ${undescribed.join(', ') || 'none'}. Unknown: ${gone.join(', ') || 'none'}.`);
}
