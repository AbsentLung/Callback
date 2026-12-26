import { ashby } from './ashby.js';
import { greenhouse } from './greenhouse.js';
import { lever } from './lever.js';
import type { JobSource, SourceName } from './types.js';

export const jobSources: Record<SourceName, JobSource> = {
  Greenhouse: greenhouse,
  Lever: lever,
  Ashby: ashby,
};
