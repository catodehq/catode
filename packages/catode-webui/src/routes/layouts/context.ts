import type { Layout } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const layoutsContext = createResourceContext<Layout>('Layouts');
export const useLayouts = layoutsContext.use;
