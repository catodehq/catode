import type { Cron } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const cronContext = createResourceContext<Cron>('Cron');
export const useCron = cronContext.use;
