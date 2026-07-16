import { hc } from 'hono/client';
import type { AppType } from './index';

// Precompiled client type — recommended for IDE perf; consumers import this.
export type Client = ReturnType<typeof hc<AppType>>;

export const makeClient = (...args: Parameters<typeof hc<AppType>>): Client => hc<AppType>(...args);

export type { AppType };
