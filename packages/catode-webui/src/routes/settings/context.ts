import type { PluginSettings } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const settingsContext = createResourceContext<PluginSettings>('Settings');
export const useSettings = settingsContext.use;
