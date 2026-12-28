import { ashby } from './ashby.js';
import { greenhouse } from './greenhouse.js';
import { lever } from './lever.js';
import type { BoardName, BoardSource, CareerPageName, JobSource } from './types.js';

export const jobSources: Record<CareerPageName, JobSource> = {
  Greenhouse: greenhouse,
  Lever: lever,
  Ashby: ashby,
};

// Filled in as each board source lands (Hacker News, Remotive).
export const boardSources: Partial<Record<BoardName, BoardSource>> = {};
