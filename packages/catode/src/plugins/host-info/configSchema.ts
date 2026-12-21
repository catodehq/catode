import { z } from 'zod';

export const hostInfoConfigSchema = z.object({
  network: z.object({
    interface: z.string().min(1).optional().meta({
      title: 'Primary network interface',
      description: 'Name of the interface to flag as `primary` in the host-info network snapshot. When unset, the plugin reads the default-route interface from the path in `paths.route` (Linux only); falls back to a wired-over-wireless name-prefix heuristic otherwise.',
    }),
  }).default({}).meta({
    title: 'Network',
    description: 'Network interface introspection.',
  }),
  paths: z.object({
    cpuinfo: z.string().min(1).optional().meta({
      title: 'CPU info file path',
      description: 'Source of CPU descriptor fields (`model name`, `Hardware`, `Model`). Unset → the Linux `/proc/cpuinfo` (absent on non-Linux → base CPU info only). Set this to read an alternative location; a set-but-unreadable path fails the boot.',
    }),
    cid: z.string().min(1).optional().meta({
      title: 'SD card CID file path',
      description: 'Source of the SD card CID register. Unset → the Raspberry Pi `/sys/block/mmcblk0/device/cid` (absent → `sd: null`). Set this for boards with a different MMC block name (`mmcblk1`, etc.); a set-but-unreadable path fails the boot.',
    }),
    route: z.string().min(1).optional().meta({
      title: 'Route table file path',
      description: 'Source of the routing table used for primary-interface detection. Unset → the Linux `/proc/net/route` (absent → name-prefix heuristic). Set this to read an alternative location; a set-but-unreadable path fails the boot.',
    }),
  }).default({}).meta({
    title: 'Source paths',
    description: 'Filesystem paths host-info reads at boot. Leave unset to use the Linux/Pi defaults (best-effort, degrade on absence); set one to point at an alternative location (then it must be readable, or boot fails).',
  }),
});
