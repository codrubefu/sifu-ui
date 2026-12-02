import { apiClient } from './apiClient';
import type { OrganizationStyleSettings } from '../utils/ui/organizationTheme';

export type ApiOrganization = {
  id: string | number;
  name: string;
  /** Optional UI theme; null/absent means the default style. */
  style_settings?: OrganizationStyleSettings | null;
};

export function getOrganizationByUrl(url: string) {
  return apiClient<ApiOrganization>(`/organizations/by-url?url=${encodeURIComponent(url)}`);
}
