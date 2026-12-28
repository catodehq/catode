import { z } from 'zod';

export const hostInfoConfigSchema = z.object({
  network: z.object({
    interface: z.string().min(1).optional().meta({
      title: 'Primary network interface',
      description: 'Name of the primary network interface. By default, this is the interface of the default route in `paths.route`. If there is none, it is detected by name, and wired interfaces are preferred.',
    }),
  }).default({}).meta({
    title: 'Network',
    description: 'Network interface options',
  }),
  paths: z.object({
    cpuinfo: z.string().min(1).optional().meta({
      title: 'CPU info file path',
      description: 'File with CPU information. The default is `/proc/cpuinfo`.',
    }),
    cid: z.string().min(1).optional().meta({
      title: 'SD card CID file path',
      description: 'File with the ID of the SD card (CID). The default is `/sys/block/mmcblk0/device/cid`. Change it if the SD card has a different device name, for example `mmcblk1`.',
    }),
    route: z.string().min(1).optional().meta({
      title: 'Route table file path',
      description: 'File with the routing table, which is used to find the primary network interface. The default is `/proc/net/route`.',
    }),
  }).default({}).meta({
    title: 'Source paths',
    description: 'Files that contain information about the computer. The default files are optional. If you set a different path, the file must be readable, otherwise the gateway doesn\'t start.',
  }),
});
