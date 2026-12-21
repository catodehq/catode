export { rendererBridgeConfigSchema } from './configSchema';
export {
  buildStateSync,
  collectRendererSlices,
  handleClientMessage,
  rendererBridgePlugin as plugin,
  setupBridgeListeners,
  setupHeartbeat,
} from './rendererBridgePlugin';
export type { HeartbeatSocket } from './rendererBridgePlugin';
export type {
  RendererBridgeConfig,
  StateSyncPayload,
  WSClientMessage,
  WSMessage,
} from './types';
