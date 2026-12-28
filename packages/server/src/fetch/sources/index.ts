import { ashby } from './ashby.js';
import { greenhouse } from './greenhouse.js';
import { hackerNews } from './hackerNews.js';
// Off until there's an API or permission; see each file for how to turn it on.
// import { hiringCafe } from './hiringCafe.js';
// import { indeed } from './indeed.js';
// import { linkedIn } from './linkedIn.js';
import { lever } from './lever.js';
import { remotive } from './remotive.js';
import type { BoardName, BoardSource, CareerPageName, JobSource } from './types.js';

export const jobSources: Record<CareerPageName, JobSource> = {
  Greenhouse: greenhouse,
  Lever: lever,
  Ashby: ashby,
};

export const boardSources: Partial<Record<BoardName, BoardSource>> = {
  'Hacker News': hackerNews,
  Remotive: remotive,
  // HiringCafe: hiringCafe,
  // LinkedIn: linkedIn,
  // Indeed: indeed,
};
