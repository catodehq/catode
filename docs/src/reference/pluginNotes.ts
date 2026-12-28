/**
 * What the code cannot say about a plugin: what it is for, and which others it belongs with.
 * Everything else on the plugins page is generated. The build fails when a plugin is missing
 * here, or when one listed here no longer exists.
 */
import { reference } from './index';

type Notes = {
  about: string;
  /** Set for a plugin that does nothing with the default config: what turns it on. */
  offUntil?: string;
};

export const pluginGroups: { label: string; plugins: Record<string, Notes> }[] = [
  {
    label: 'What is on screen',
    plugins: {
      channels: { about: 'The list of everything that can be displayed, whichever plugin provides it. Other plugins fill the list and everything else refers to a channel by name.' },
      'managed-channels': { about: 'The channels an operator creates and edits. Deleting one that is still in use is refused unless it is forced.' },
      outputs: { about: 'Which channel each output shows, and temporary flashes that end by themselves.' },
      layouts: { about: 'How a display is divided into areas, and which output each area shows. A fresh install has one layout, `main`, with one area that fills the display.' },
      layers: { about: 'What plugins draw above the layouts, such as the lock screen. Only the plugin that provides a layer controls it.' },
      lock: { about: 'Covers the display with a lock screen, with a channel of your choice on it if you set one. It can unlock by itself after a duration or at a time.' },
      notifications: { about: 'Messages that stack up on the display, each with a severity. One with a duration goes by itself.' },
    },
  },
  {
    label: 'Automation',
    plugins: {
      cron: { about: 'Runs a command on a schedule and remembers how the last run ended.' },
      scripts: { about: 'Named sequences of commands, with pauses and steps that run side by side.' },
      webhooks: { about: 'Runs a command when an HTTP request arrives.' },
    },
  },
  {
    label: 'The device',
    plugins: {
      screenshots: { about: 'Asks renderers for a picture of what they show and keeps the files. It can take them at an interval and remove old ones.' },
      'host-info': { about: 'The operating system, CPU, memory and network of the gateway’s host.' },
      addresses: { about: 'Where each part of catode listens, with a URL that is ready to use.' },
      'host-control': {
        about: 'Reboots or shuts down the host by running a shell command you configure.',
        offUntil: 'its shell commands are in the config',
      },
      services: { about: 'Restarts the services of an installation made by the installer.' },
      'connectivity-check': {
        about: 'Checks whether the host reaches the internet, and shows a notice on the display while it does not.',
        offUntil: '`connectivity-check.every` is set',
      },
      certs: { about: 'Self-signed certificates that renderers accept, by fingerprint.' },
    },
  },
  {
    label: 'Access',
    plugins: {
      auth: {
        about: 'Clients ask for access, an admin approves them, and each gets a token with a role.',
        offUntil: '`auth.enabled` is `true`',
      },
    },
  },
  {
    label: 'Transports',
    plugins: {
      'rest-api': { about: 'The HTTP API that the web UI and the command line use. It contains no code for any feature: it serves what the other plugins declare.' },
      'renderer-bridge': { about: 'The WebSocket server renderers connect to. It sends them state and receives their screenshots.' },
      mqtt: {
        about: 'Takes commands from an MQTT broker and publishes chosen slices of the state to it.',
        offUntil: '`mqtt.enabled` is `true`',
      },
      'dev-http': { about: 'Inspection for developers, on this machine only. `catode repl` talks to it.' },
    },
  },
  {
    label: 'For testing',
    plugins: {
      'mock-renderer': {
        about: 'Connects like a renderer and records what it receives, without drawing anything.',
        offUntil: '`mock-renderer.enabled` is `true`',
      },
    },
  },
];

const described = pluginGroups.flatMap((group) => Object.keys(group.plugins));
const existing = reference.plugins.map((plugin) => plugin.name);
const undescribed = existing.filter((name) => !described.includes(name));
const gone = described.filter((name) => !existing.includes(name));
if (undescribed.length > 0 || gone.length > 0) {
  throw new Error(`src/reference/pluginNotes.ts is out of step with the code. Missing: ${undescribed.join(', ') || 'none'}. No longer a plugin: ${gone.join(', ') || 'none'}.`);
}
