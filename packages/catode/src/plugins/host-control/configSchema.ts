import { z } from 'zod';

const shellCommandSchema = z.string().min(1).optional();

export const hostControlConfigSchema = z.object({
  reboot: shellCommandSchema.meta({
    title: 'Reboot',
    description: 'The shell command the `host-control:reboot` command runs, for example `sudo /sbin/reboot`. Unset: the command does not exist.',
  }),
  shutdown: shellCommandSchema.meta({
    title: 'Shut down',
    description: 'The shell command the `host-control:shutdown` command runs, for example `sudo /sbin/shutdown -P now`. Unset: the command does not exist.',
  }),
  'restart-application': shellCommandSchema.meta({
    title: 'Restart the application',
    description: 'The shell command the `host-control:restart-application` command runs, for example `systemctl --user restart catode-renderer`. Unset: the command does not exist.',
  }),
});
