import type { DownloadsApi } from '@shared/api/downloads';
import type { ServiceContext } from './ServiceContext';

export function createDownloadsService({ windowDownloads }: Pick<ServiceContext, 'windowDownloads'>): DownloadsApi {
  return { release: (scope) => windowDownloads.release(scope) };
}
