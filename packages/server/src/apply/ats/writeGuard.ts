import type { BrowserContext, Request, Route } from 'playwright';

const atsHosts = ['greenhouse.io', 'lever.co', 'ashbyhq.com'];
// Blocked writes per guarded context, for logs and tests.
const guarded = new WeakMap<BrowserContext, string[]>();

export function isAtsHost(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return atsHosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** Reads only: GET/HEAD/OPTIONS, plus Ashby's GraphQL queries (its page reads the form that way). Never a mutation. */
export function isRead(req: Pick<Request, 'method' | 'url' | 'postData'>): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return true;
  if (req.method() !== 'POST' || !isAtsHost(req.url()) || !new URL(req.url()).pathname.endsWith('/non-user-graphql')) return false;
  try {
    const query: unknown = (JSON.parse(req.postData() ?? '') as { query?: unknown }).query;
    return typeof query === 'string' && /^\s*query\b/.test(query);
  } catch {
    return false;
  }
}

// A request belongs to an ATS page if it goes to an ATS, or an ATS page or frame sends it (uploads go to storage hosts).
function fromAtsPage(req: Request): boolean {
  if (isAtsHost(req.url())) return true;
  try {
    const frame = req.frame();
    return isAtsHost(frame.url()) || isAtsHost(frame.page().url());
  } catch {
    // Service-worker requests have no frame; their URL decided above.
    return false;
  }
}

/**
 * Dry run on Greenhouse, Lever and Ashby: abort every request that could write (autosave, resume upload on pick,
 * Submit), so nothing the user filled in leaves the machine. Other pages (the local fake ATS) are untouched.
 */
export async function guardWrites(context: BrowserContext): Promise<void> {
  if (guarded.has(context)) return;
  const blocked: string[] = [];
  guarded.set(context, blocked);
  await context.route('**/*', (route: Route) => {
    const req = route.request();
    if (isRead(req) || !fromAtsPage(req)) return route.fallback();
    blocked.push(`${req.method()} ${new URL(req.url()).host}${new URL(req.url()).pathname}`);
    return route.abort('blockedbyclient');
  });
}

export function isGuarded(context: BrowserContext): boolean {
  return guarded.has(context);
}

export function blockedWrites(context: BrowserContext): readonly string[] {
  return guarded.get(context) ?? [];
}
