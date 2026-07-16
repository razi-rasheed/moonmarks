import { makeClient } from '@moonmarks/api/client';

// Same-origin '/' in dev (Vite proxies /api → Worker); VITE_API_URL in prod.
const baseUrl = import.meta.env.VITE_API_URL ?? '/';

export const client = makeClient(baseUrl, { init: { credentials: 'include' } });
