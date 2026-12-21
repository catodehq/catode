import { z } from 'zod';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const coreConfigSchema = z.object({
  'data-dir': z.string().default('./data'),
  'plugins-dir': z
    .string()
    .optional()
    .describe('Where installed plugins live (`catode plugins install`). Defaults to `<data-dir>/plugins`. Plugins are code that runs with the service\'s privileges, so a hardened install points this at a directory the service user cannot write.'),
  name: z
    .string()
    .min(1)
    .optional()
    .describe('Instance/device name identifying this catode (MQTT topics, host-info); independent of the OS hostname, defaults to it when omitted.'),
  logger: z
    .object({
      level: z.enum([
        'debug',
        'info',
        'warn',
        'error',
      ]).default('info'),
      pretty: z.boolean().default(false),
    })
    .default({
      level: 'info',
      pretty: false,
    }),
});

export type CoreConfig = z.infer<typeof coreConfigSchema>;
