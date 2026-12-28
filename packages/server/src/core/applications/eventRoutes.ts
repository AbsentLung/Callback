import { type ApplicationEvent, idParamsSchema } from '@callback/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';
import { notFound } from '../errors.js';
import type { AttemptEvents } from './attemptEvents.js';

type Deps = { db: Db; events: AttemptEvents };

// Proxies and browsers drop an idle stream; a comment line every so often keeps it open.
export const heartbeatMs = 15_000;

async function loadState(db: Db, userId: number, id: number) {
  const [row] = await db
    .select({
      endedAt: applications.endedAt, step: applications.step, stepMessage: applications.stepMessage,
      stepAt: applications.stepAt,
    })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return row;
}

const frame = ({ event, data }: ApplicationEvent) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export async function eventRoutes(api: FastifyInstance, { db, events }: Deps): Promise<void> {
  api.get('/applications/:id/events', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    // Listen before reading the state, so an event in between is held rather than lost.
    const held: ApplicationEvent[] = [];
    let write = (e: ApplicationEvent) => void held.push(e);
    const unsubscribe = events.subscribe(id, (e) => write(e));
    const state = await loadState(db, req.userId, id).catch((err: unknown) => {
      unsubscribe();
      throw err;
    });

    // Writing to the raw response skips Fastify's headers, so the CORS ones from onRequest are copied here.
    reply.hijack();
    const raw = reply.raw;
    const fastifyHeaders = Object.entries(reply.getHeaders()).filter(
      (h): h is [string, string | number | string[]] => h[1] !== undefined,
    );
    raw.writeHead(200, {
      ...Object.fromEntries(fastifyHeaders),
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    // Send the headers now; otherwise a client waits until the first event, which may be minutes away.
    raw.flushHeaders();
    const heartbeat = setInterval(() => raw.write(': keep-alive\n\n'), heartbeatMs);
    const close = () => {
      clearInterval(heartbeat);
      unsubscribe();
      raw.end();
    };
    req.raw.on('close', close);

    write = (e) => {
      if (raw.writableEnded) return;
      raw.write(frame(e));
      if (e.event === 'ended') close();
    };
    if (state.endedAt) return write({ event: 'ended', data: { at: state.endedAt.toISOString() } });
    if (state.step && state.stepAt) {
      write({ event: 'progress', data: { step: state.step, message: state.stepMessage ?? '', at: state.stepAt.toISOString() } });
    }
    for (const e of held) write(e);
  });
}
