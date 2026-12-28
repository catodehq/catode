import { z } from 'zod';

const shellCommandSchema = z.string().min(1).optional();

export const hostControlConfigSchema = z.object({
  reboot: shellCommandSchema.meta({
    title: 'Reboot',
    description: 'Shell command that restarts the computer, for example `sudo /sbin/reboot`. If not set, the command `host-control:reboot` is not available.',
  }),
  shutdown: shellCommandSchema.meta({
    title: 'Shut down',
    description: 'Shell command that shuts down the computer, for example `sudo /sbin/shutdown -P now`. If not set, the command `host-control:shutdown` is not available.',
  }),
});
