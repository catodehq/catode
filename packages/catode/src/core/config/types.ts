import { z } from 'zod';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const coreConfigSchema = z.object({
  'data-dir': z.string().default('./data'),
  'plugins-dir': z
    .string()
    .optional()
    .describe('Directory of the installed plugins. The default is `<data-dir>/plugins`. Plugins run with the permissions of the gateway. For additional security, use a directory that the user of the gateway can\'t write to.'),
  name: z
    .string()
    .min(1)
    .optional()
    .describe('Name of this gateway, for example in MQTT topics. The default is the hostname of the computer.'),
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
