import type { Script } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const scriptsContext = createResourceContext<Script>('Scripts');
export const useScripts = scriptsContext.use;
