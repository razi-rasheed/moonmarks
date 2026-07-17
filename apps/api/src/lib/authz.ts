import { and, eq, inArray, or, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { type MarkRow, markPeers, marks, profiles } from '../db/schema';

type DB = DrizzleD1Database;

async function isPeer(db: DB, markId: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: markPeers.id })
    .from(markPeers)
    .where(and(eq(markPeers.markId, markId), eq(markPeers.peerEmail, email)))
    .limit(1);
  return Boolean(row);
}

async function ownersManagerEmail(db: DB, ownerEmail: string): Promise<string | null> {
  const [row] = await db
    .select({ managerEmail: profiles.managerEmail })
    .from(profiles)
    .where(eq(profiles.email, ownerEmail))
    .limit(1);
  return row?.managerEmail ?? null;
}

// A mark is readable by: its owner, the manager named on the mark, the owner's
// profile manager, or any assigned peer.
export async function canReadMark(db: DB, mark: MarkRow, requesterEmail: string): Promise<boolean> {
  if (requesterEmail === mark.ownerEmail) return true;
  if (mark.managerEmail && requesterEmail === mark.managerEmail) return true;
  if (requesterEmail === (await ownersManagerEmail(db, mark.ownerEmail))) return true;
  return isPeer(db, mark.id, requesterEmail);
}

// The requester's review role for a mark, or null if they may not review it.
export async function resolveReviewerRole(
  db: DB,
  mark: MarkRow,
  requesterEmail: string,
): Promise<'manager' | 'peer' | null> {
  if (requesterEmail === mark.ownerEmail) return null; // owners never review their own mark
  if (mark.managerEmail && requesterEmail === mark.managerEmail) return 'manager';
  if (requesterEmail === (await ownersManagerEmail(db, mark.ownerEmail))) return 'manager';
  if (await isPeer(db, mark.id, requesterEmail)) return 'peer';
  return null;
}

// SQL predicate: marks the requester may read.
export function visibleMarksWhere(db: DB, requesterEmail: string): SQL {
  const peerMarkIds = db
    .select({ id: markPeers.markId })
    .from(markPeers)
    .where(eq(markPeers.peerEmail, requesterEmail));
  const managedOwners = db
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.managerEmail, requesterEmail));
  return or(
    eq(marks.ownerEmail, requesterEmail),
    eq(marks.managerEmail, requesterEmail),
    inArray(marks.ownerEmail, managedOwners),
    inArray(marks.id, peerMarkIds),
  ) as SQL;
}
