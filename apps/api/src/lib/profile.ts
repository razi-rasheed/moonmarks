import type { UpdateProfile } from '@moonmarks/shared';
import { eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { AccessIdentity } from '../access';
import { type ProfileRow, profiles } from '../db/schema';

type DB = DrizzleD1Database;

function defaultDisplayName(identity: AccessIdentity): string {
  if (identity.name && identity.name.trim().length > 0) return identity.name.trim();
  const localPart = identity.email.split('@')[0];
  return localPart && localPart.length > 0 ? localPart : identity.email;
}

// Upsert the caller's profile from Access identity. Row is created once (on
// first request); the display name / manager / cadence defaults only apply on
// insert. Returns the current row.
export async function ensureProfile(db: DB, identity: AccessIdentity): Promise<ProfileRow> {
  await db
    .insert(profiles)
    .values({
      email: identity.email,
      sub: identity.sub,
      displayName: defaultDisplayName(identity),
      cadenceAnchor: Date.now(),
    })
    .onConflictDoNothing({ target: profiles.email });
  const row = await getProfileByEmail(db, identity.email);
  if (!row) throw new Error('profile upsert failed');
  return row;
}

export async function getProfileByEmail(db: DB, email: string): Promise<ProfileRow | undefined> {
  const [row] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
  return row;
}

export async function updateProfileByEmail(
  db: DB,
  email: string,
  patch: UpdateProfile,
): Promise<ProfileRow | undefined> {
  const [row] = await db
    .update(profiles)
    .set({ ...patch, updatedAt: Date.now() })
    .where(eq(profiles.email, email))
    .returning();
  return row;
}
