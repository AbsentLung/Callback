import { applicationsPageSchema, type ApplicationTab } from '@callback/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export function useApplications(tab: ApplicationTab) {
  return useQuery({
    queryKey: ['applications', tab],
    queryFn: () => api(`/applications?tab=${tab}`, applicationsPageSchema),
  });
}
