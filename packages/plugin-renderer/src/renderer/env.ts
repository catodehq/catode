import type { RendererConfig } from '@/config';
import { selectHost } from './host';
import type { Host } from './host';
import { DEFAULT_CONFIG } from './host/browser';

export const host: Host = selectHost();

export const rendererConfig: RendererConfig | null = host.config;

export const bridgeUrl: string = (rendererConfig ?? DEFAULT_CONFIG).bridgeUrl;
