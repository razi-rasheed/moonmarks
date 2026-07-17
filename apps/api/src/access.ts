import type { MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from 'jose';
import { ApiError } from './errors';

export interface Bindings {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string; // "https://<team>.cloudflareaccess.com" (also the iss)
  ACCESS_AUD: string; // Application Audience (AUD) tag
  ACCESS_DEV_BYPASS?: string; // "true" only in local .dev.vars
  DEV_USER_EMAIL?: string;
  WEB_ORIGIN: string; // exact web origin allowed by CORS (never "*" with credentials)
}

export interface AccessIdentity {
  email: string;
  sub: string;
  name?: string;
}

export interface Variables {
  user: AccessIdentity;
}

// createRemoteJWKSet caches keys inside the returned closure. Build ONCE at
// module scope so the key set is reused across requests in a warm isolate;
// jose refetches on an unknown `kid` (key rotation) within its own cooldown.
let cachedDomain: string | undefined;
let cachedJWKS: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJWKS(teamDomain: string) {
  if (!cachedJWKS || cachedDomain !== teamDomain) {
    cachedDomain = teamDomain;
    cachedJWKS = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
  }
  return cachedJWKS;
}

function extractIdentity(
  payload: JWTPayload & { email?: unknown; name?: unknown },
): AccessIdentity {
  const email = payload.email;
  const sub = payload.sub;
  if (typeof email !== 'string' || typeof sub !== 'string') {
    throw new ApiError(401, 'access_invalid', 'Access JWT missing email or sub');
  }
  return { email, sub, name: typeof payload.name === 'string' ? payload.name : undefined };
}

export const accessMiddleware: MiddlewareHandler<{
  Bindings: Bindings;
  Variables: Variables;
}> = async (c, next) => {
  // Dev bypass: ONLY when the var is literally "true" (set in .dev.vars).
  // The X-Dev-User-Email header lets tests/local dev impersonate any user so
  // owner/manager/peer authorization can be exercised. No effect in production
  // (this whole branch is gated on ACCESS_DEV_BYPASS === 'true').
  if (c.env.ACCESS_DEV_BYPASS === 'true') {
    const email = c.req.header('X-Dev-User-Email') ?? c.env.DEV_USER_EMAIL ?? 'dev@example.com';
    c.set('user', { email, sub: `dev-${email}` });
    await next();
    return;
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) {
    throw new ApiError(401, 'access_missing', 'Missing Cloudflare Access JWT');
  }

  try {
    const { payload } = await jwtVerify(token, getJWKS(c.env.ACCESS_TEAM_DOMAIN), {
      issuer: c.env.ACCESS_TEAM_DOMAIN,
      audience: c.env.ACCESS_AUD,
      algorithms: ['RS256'], // Access signs with RS256; pin to prevent alg confusion.
    });
    c.set('user', extractIdentity(payload));
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, 'access_denied', 'Invalid Cloudflare Access JWT');
  }
  await next();
};
