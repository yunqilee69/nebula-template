import { request } from '@/request/request';
import type { FrontendPreferences, FrontendThemeCatalog } from '@/types/frontend-preferences';

export const frontendPreferencesService = {
  getPreferences: () => request<FrontendPreferences>({ method: 'GET', url: '/api/frontend/preferences' }),
  updatePreferences: (data: FrontendPreferences) =>
    request<FrontendPreferences>({ method: 'PUT', url: '/api/frontend/preferences', data }),
  getThemes: () => request<FrontendThemeCatalog>({ method: 'GET', url: '/api/frontend/themes' }),
};
