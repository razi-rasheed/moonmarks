import { zValidator } from '@hono/zod-validator';
import {
  CreateItemSchema,
  CreateMarkSchema,
  UpdateMarkSchema,
  UpdateProfileSchema,
  UpsertReviewSchema,
} from '@moonmarks/shared';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { accessMiddleware, type Bindings, type Variables } from './access';
import { items } from './db/schema';
import { ApiError, onError } from './errors';
import { canReadMark, resolveReviewerRole } from './lib/authz';
import {
  createMark,
  deleteMark,
  getMarkDetail,
  getMarkRow,
  listMarks,
  updateMark,
} from './lib/marks';
import { ensureProfile, getProfileByEmail, updateProfileByEmail } from './lib/profile';
import { upsertReview } from './lib/reviews';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.onError(onError);

// CORS FIRST: web (Pages) and api (Worker) deploy cross-origin and the client
// sends credentials, so preflight OPTIONS must be answered with the exact web
// origin BEFORE the Access guard runs. cors() short-circuits OPTIONS with 204,
// so accessMiddleware never sees a preflight; GET/POST/DELETE still fall through
// to it unchanged. Specific origin (never "*") is required with credentials.
app.use(
  '/api/*',
  cors({
    origin: (_origin, c) => c.env.WEB_ORIGIN,
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-Dev-User-Email'],
  }),
);

// Verify Access identity on every /api route (dev bypass handled inside).
app.use('/api/*', accessMiddleware);

// CRITICAL: chain every route in ONE expression so endpoint types accumulate
// onto `routes`. AppType is inferred from this value, not from `app`.
const routes = app
  .get('/api/me', async (c) => {
    const db = drizzle(c.env.DB);
    const profile = await ensureProfile(db, c.get('user'));
    return c.json(profile);
  })
  .get('/api/profile', async (c) => {
    const db = drizzle(c.env.DB);
    const profile = await getProfileByEmail(db, c.get('user').email);
    if (!profile) throw new ApiError(404, 'not_found', 'Profile not found');
    return c.json(profile);
  })
  .patch(
    '/api/profile',
    zValidator('json', UpdateProfileSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const updated = await updateProfileByEmail(db, c.get('user').email, c.req.valid('json'));
      if (!updated) throw new ApiError(404, 'not_found', 'Profile not found');
      return c.json(updated);
    },
  )
  .get('/api/health', async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1').first();
      return c.json({ status: 'ok', db: true } as const);
    } catch {
      return c.json({ status: 'ok', db: false } as const);
    }
  })
  .get('/api/items', async (c) => {
    const db = drizzle(c.env.DB);
    const rows = await db.select().from(items).all();
    return c.json(rows);
  })
  .post(
    '/api/items',
    zValidator('json', CreateItemSchema, (result, _c) => {
      if (!result.success) {
        throw new ApiError(400, 'validation_error', 'Invalid request body');
      }
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const input = c.req.valid('json');
      const [created] = await db.insert(items).values(input).returning();
      return c.json(created, 201);
    },
  )
  .delete('/api/items/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const id = c.req.param('id');
    const [deleted] = await db.delete(items).where(eq(items.id, id)).returning({ id: items.id });
    if (!deleted) throw new ApiError(404, 'not_found', `Item ${id} not found`);
    return c.json({ id: deleted.id });
  })
  .post(
    '/api/marks',
    zValidator('json', CreateMarkSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const mark = await createMark(db, c.get('user').email, c.req.valid('json'), Date.now());
      return c.json(mark, 201);
    },
  )
  .get('/api/marks', async (c) => {
    const db = drizzle(c.env.DB);
    const q = c.req.query();
    const periodRaw = q.period;
    const period = periodRaw !== undefined ? Number(periodRaw) : undefined;
    const marksList = await listMarks(db, c.get('user').email, {
      status: q.status,
      tag: q.tag,
      period: period !== undefined && Number.isFinite(period) ? period : undefined,
      owner: q.owner,
      q: q.q,
      sort: q.sort,
      order: q.order === 'asc' ? 'asc' : q.order === 'desc' ? 'desc' : undefined,
    });
    return c.json(marksList);
  })
  // Static path registered above must precede this param route — Hono
  // matches in registration order.
  .get('/api/marks/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const row = await getMarkRow(db, c.req.param('id'));
    // 404 (not 403) for unreadable marks so existence isn't leaked.
    if (!row || !(await canReadMark(db, row, c.get('user').email)))
      throw new ApiError(404, 'not_found', 'Mark not found');
    return c.json(await getMarkDetail(db, row));
  })
  .delete('/api/marks/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const row = await getMarkRow(db, c.req.param('id'));
    if (!row || row.ownerEmail !== c.get('user').email)
      throw new ApiError(404, 'not_found', 'Mark not found');
    await deleteMark(db, row.id);
    return c.json({ id: row.id });
  })
  .patch(
    '/api/marks/:id',
    zValidator('json', UpdateMarkSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const row = await getMarkRow(db, c.req.param('id'));
      if (!row || row.ownerEmail !== c.get('user').email)
        throw new ApiError(404, 'not_found', 'Mark not found');
      return c.json(await updateMark(db, row, c.req.valid('json')));
    },
  )
  .put(
    '/api/marks/:id/review',
    zValidator('json', UpsertReviewSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const row = await getMarkRow(db, c.req.param('id'));
      if (!row) throw new ApiError(404, 'not_found', 'Mark not found');
      const role = await resolveReviewerRole(db, row, c.get('user').email);
      if (!role) throw new ApiError(403, 'forbidden', 'Not allowed to review this mark');
      const saved = await upsertReview(
        db,
        row,
        c.get('user').email,
        role,
        c.req.valid('json'),
        Date.now(),
      );
      return c.json(saved);
    },
  );

export type AppType = typeof routes;

export default app;
