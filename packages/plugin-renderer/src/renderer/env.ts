import type { RendererConfig } from '@/config';

export const isElectron: boolean
  = typeof window !== 'undefined' && 'catode' in window;

const BROWSER_DEFAULT_CONFIG: RendererConfig = {
  bridgeUrl: 'ws://127.0.0.1:5100/',
  rendererName: 'main',
  reconnectMs: 1000,
  fullscreen: false,
  kiosk: false,
  width: 1920,
  height: 1080,
  devtools: false,
  splash: true,
};

export const rendererConfig: RendererConfig | null = isElectron
  ? window.catode.config
  : BROWSER_DEFAULT_CONFIG;

export const bridgeUrl: string = (rendererConfig ?? BROWSER_DEFAULT_CONFIG).bridgeUrl;
