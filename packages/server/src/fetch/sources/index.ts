import { greenhouse } from './greenhouse.js';
import type { JobSource, SourceName } from './types.js';

export const jobSources: Partial<Record<SourceName, JobSource>> = {
  Greenhouse: greenhouse,
};
