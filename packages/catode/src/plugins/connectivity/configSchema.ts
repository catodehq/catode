import { z } from 'zod';
import { intervalSchema } from '../../schemas/interval.ts';

export type ConnectivityTarget = {
  host: string;
  port: number;
};

const TARGET_PATTERN = /^(?:\[([0-9a-fA-F:.]+)\]|([^\s:[\]]+)):(\d{1,5})$/;

export function parseTarget(text: string): ConnectivityTarget | undefined {
  const match = TARGET_PATTERN.exec(text);
  if (match === null) {
    return undefined;
  }
  const port = Number(match[3]);
  if (port < 1 || port > 65_535) {
    return undefined;
  }
  return {
    host: match[1] ?? match[2]!,
    port,
  };
}

const targetSchema = z
  .string()
  .refine(
    (value) => parseTarget(value) !== undefined,
    { message: 'must be `<host>:<port>` (e.g. "1.1.1.1:443", "[2606:4700:4700::1111]:443")' },
  );

export const connectivityConfigSchema = z.object({
  every: intervalSchema.optional().meta({
    title: 'Check interval',
    description: 'How often the gateway checks whether its host reaches the internet, as a duration (`30s`, `1m`). Counted from the start of the gateway. Unset: nothing is checked and no notice is shown.',
  }),
  targets: z
    .array(targetSchema)
    .min(1)
    .default([
      '1.1.1.1:443',
      '8.8.8.8:443',
    ])
    .meta({
      title: 'Targets',
      description: 'Where a check opens a TCP connection, each as `<host>:<port>`. The host is online when one of them accepts it.',
    }),
});
