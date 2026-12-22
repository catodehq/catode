import { contextBridge } from 'electron';
import type { RendererConfig } from './config';

const PREFIX = '--catode-config=';

function loadConfigFromArgs(): RendererConfig | null {
  const arg = process.argv.find((value) => value.startsWith(PREFIX));
  if (arg === undefined) {
    return null;
  }
  try {
    return JSON.parse(arg.slice(PREFIX.length)) as RendererConfig;
  } catch {
    return null;
  }
}

const config = loadConfigFromArgs();

contextBridge.exposeInMainWorld(
  'catode',
  { config },
);
