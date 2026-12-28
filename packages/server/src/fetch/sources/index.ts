import { ashby } from './ashby.js';
import { greenhouse } from './greenhouse.js';
// Off until there's an API or permission; see each file for how to turn it on.
// import { hiringCafe } from './hiringCafe.js';
// import { indeed } from './indeed.js';
// import { linkedIn } from './linkedIn.js';
import { lever } from './lever.js';
import type { BoardName, BoardSource, CareerPageName, JobSource } from './types.js';

export const jobSources: Record<CareerPageName, JobSource> = {
  Greenhouse: greenhouse,
  Lever: lever,
  Ashby: ashby,
};

// Filled in as each board source lands (Hacker News, Remotive).
export const boardSources: Partial<Record<BoardName, BoardSource>> = {
  // HiringCafe: hiringCafe,
  // LinkedIn: linkedIn,
  // Indeed: indeed,
};
