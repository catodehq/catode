import { isIP } from 'node:net';
import { z } from 'zod';
import { intervalSchema } from '../../schemas/interval.ts';

const HOST_NAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/;

const targetSchema = z
  .string()
  .refine(
    (value) => isIP(value) !== 0 || HOST_NAME_PATTERN.test(value),
    { message: 'must be a host name or an IP address (e.g. "1.1.1.1", "2606:4700:4700::1111", "gateway.example.com")' },
  );

export const connectivityCheckConfigSchema = z.object({
  every: intervalSchema.optional().meta({
    title: 'Check interval',
    description: 'Interval between checks, for example `30s` or `1m`. If not set, the connection is not checked.',
  }),
  targets: z
    .array(targetSchema)
    .min(1)
    .default([
      '1.1.1.1',
      '8.8.8.8',
    ])
    .meta({
      title: 'Targets',
      description: 'Hostnames or IP addresses to ping. The computer is online if at least one of them responds.',
    }),
});
