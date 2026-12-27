import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { progressHandler } from './progress';

export const worker = setupWorker(...handlers, progressHandler());
