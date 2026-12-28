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

const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Local means this machine (the fake ATS in tests). Non-http URLs (about:blank, data:) never reach a site.
export function isLocal(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return true;
    return localHosts.has(u.hostname) || u.hostname.endsWith('.localhost');
  } catch {
    return true;
  }
}

// Guarded if it goes to a real site, or a real site's page or frame sends it (a local page posting to the web counts).
function leavesTheMachine(req: Request): boolean {
  if (!isLocal(req.url())) return true;
  try {
    const frame = req.frame();
    return !isLocal(frame.url()) || !isLocal(frame.page().url());
  } catch {
    // Service-worker requests have no frame; their URL decided above.
    return false;
  }
}

/**
 * Dry run: on every site that isn't local, abort each request that could write (autosave, a resume upload on pick,
 * Submit, analytics), so nothing the user filled in leaves the machine. Local pages (the fake ATS) are untouched.
 */
export async function guardWrites(context: BrowserContext): Promise<void> {
  if (guarded.has(context)) return;
  const blocked: string[] = [];
  guarded.set(context, blocked);
  await context.route('**/*', (route: Route) => {
    const req = route.request();
    if (isRead(req) || !leavesTheMachine(req)) return route.fallback();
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
