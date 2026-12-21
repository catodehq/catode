import type { z } from '@/core/zod';
import type { mqttConfigSchema } from './configSchema';

export type MqttConfig = z.infer<typeof mqttConfigSchema>;

export type MqttQoS = 0 | 1 | 2;

export type MqttState = {
  connected: boolean;
  broker: string | null;
  lastError: string | null;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'mqtt:connected': { broker: string };
    'mqtt:disconnected': { error?: string };
  }
}
