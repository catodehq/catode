import type { Webhook } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const webhooksContext = createResourceContext<Webhook>('Webhooks');
export const useWebhooks = webhooksContext.use;
