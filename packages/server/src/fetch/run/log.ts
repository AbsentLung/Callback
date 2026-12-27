export type Log = (event: string, fields?: Record<string, unknown>) => void;

// One JSON object per line, so the Activity screen can read the worker's log later.
export const jsonLog: Log = (event, fields = {}) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), service: 'fetch', event, ...fields }));
};
