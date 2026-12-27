import type { Entry } from '@/api/resources';
import { createResourceContext } from '@/lib/resourceContext';

export const entriesContext = createResourceContext<Entry>('Entries');
export const useEntries = entriesContext.use;
