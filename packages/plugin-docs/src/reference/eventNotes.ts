/**
 * The description of each event. The rest of the events page is generated from the code.
 * The build fails if this list doesn't match the existing events.
 */
import { reference } from './index';

export const eventNotes: Record<string, string> = {
  'addresses:provided': 'A plugin has provided its addresses. `addresses` contains all addresses of this plugin.',
  'auth:approved': 'A request for access was approved.',
  'auth:rejected': 'A request for access was rejected.',
  'auth:requested': 'A client has requested access.',
  'auth:revoked': 'The access of a client was revoked.',
  'certs:created': 'A trusted certificate was added.',
  'certs:deleted': 'A trusted certificate was removed.',
  'certs:updated': 'A trusted certificate was replaced by an import.',
  'channels:provided': 'A plugin has provided its channels. `channels` contains all channels of this plugin.',
  'connectivity-check:changed': 'The status of the internet connection has changed.',
  'cron:created': 'A schedule was created.',
  'cron:deleted': 'A schedule was deleted.',
  'cron:fire-completed': 'A schedule has run its command. The times are in milliseconds since 1970.',
  'cron:fire-errored': 'The command of a schedule has failed. `message` contains the reason.',
  'cron:updated': 'A schedule was changed, enabled or disabled.',
  'host-info:network-changed': 'The network interfaces or addresses of the gateway computer have changed.',
  'layers:provided': 'A plugin has provided its layers. `layers` contains all layers of this plugin.',
  'layouts:created': 'A layout was created.',
  'layouts:deleted': 'A layout was deleted.',
  'layouts:updated': 'A layout or one of its areas was changed, or the layout was shown or hidden.',
  'lock:locked': 'The lock screen was shown. `channel` is the channel on the lock screen, if there is one.',
  'lock:unlocked': 'The lock screen was removed.',
  'managed-channels:created': 'A managed channel was created.',
  'managed-channels:deleted': 'A managed channel was deleted.',
  'managed-channels:updated': 'A managed channel was changed.',
  'mock-renderer:connected': 'The simulated renderer has connected to the gateway.',
  'mock-renderer:disconnected': 'The simulated renderer has lost its connection to the gateway.',
  'mock-renderer:refresh-received': 'The simulated renderer was told to reload an output.',
  'mock-renderer:state-synced': 'The simulated renderer has received the current state.',
  'mqtt:connected': 'The gateway has connected to the MQTT broker.',
  'mqtt:disconnected': 'The connection to the MQTT broker was closed or has failed. `error` contains the reason, if it is known. The event can occur more than once for the same interruption.',
  'notifications:cancelled': 'A notification was removed, by a command or because its duration has ended.',
  'notifications:shown': 'A notification was shown or replaced.',
  'outputs:displayed': 'A command has displayed a channel on an output, also if it is the same channel as before. `channel` is `null` if the output was cleared. For a flash, `output` is `flash:<output>`, and the event occurs again with `null` when the flash ends.',
  'outputs:refreshed': 'The page on an output is reloaded.',
  'renderer-bridge:identify-requested': 'Renderers are told to show the start screen. Without `renderer`, the event is for all renderers.',
  'renderer-bridge:restart-requested': 'Renderers are told to restart. Without `renderer`, the event is for all renderers.',
  'scheduler:cancelled': 'A timer was cancelled, or discarded when the gateway started.',
  'scheduler:fired': 'The time of a timer has passed, and its command runs.',
  'scheduler:scheduled': 'A timer was set. `fireAt` is the time in milliseconds since 1970.',
  'screenshots:loaded': 'The gateway has started and found existing screenshots.',
  'screenshots:pruned': 'Old screenshots of a renderer were deleted. `kept` contains the remaining ones.',
  'screenshots:received': 'A renderer has sent a screenshot. `png` contains the image in Base64. To use the saved file, listen to `screenshots:saved` instead.',
  'screenshots:requested': 'All renderers are told to take a screenshot.',
  'screenshots:saved': 'A screenshot was saved. `path` and `thumbPath` are the paths of the image and its preview.',
  'scripts:created': 'A script was created.',
  'scripts:deleted': 'A script was deleted.',
  'scripts:run-completed': 'A script has finished.',
  'scripts:run-errored': 'A script has failed. `stepIndex` is the position of the failed step and starts at 0.',
  'scripts:run-started': 'A script was started.',
  'scripts:run-stopped': 'A script was stopped before it finished.',
  'scripts:updated': 'A script was changed.',
  'settings:changed': 'The settings of a plugin have changed. `previous` and `next` contain all settings of the plugin.',
  'webhooks:created': 'A webhook was created.',
  'webhooks:deleted': 'A webhook was deleted.',
  'webhooks:fire-completed': 'A webhook has run its command. The times are in milliseconds since 1970.',
  'webhooks:fire-errored': 'The command of a webhook has failed. `message` contains the reason.',
  'webhooks:token-set': 'A webhook got a token: its first one, or a new one that replaces the one before.',
  'webhooks:updated': 'A webhook was changed, enabled or disabled.',
};

const existing = reference.events.map(({ name }) => name);
const undescribed = existing.filter((name) => eventNotes[name] === undefined);
const gone = Object.keys(eventNotes).filter((name) => !existing.includes(name));
if (undescribed.length > 0 || gone.length > 0) {
  throw new Error(`src/reference/eventNotes.ts doesn't match the events. Missing: ${undescribed.join(', ') || 'none'}. Unknown: ${gone.join(', ') || 'none'}.`);
}
