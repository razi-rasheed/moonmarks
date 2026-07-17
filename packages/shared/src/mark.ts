import * as z from 'zod';
import { DimensionSchema, OwnershipSchema, StatusSchema } from './dimensions';

export const EvidenceSchema = z.object({
  url: z.url(),
  label: z.string().max(120).optional(),
});

export const RoadblockSchema = z.object({
  description: z.string().min(1).max(500),
  url: z.url().optional(),
});

export const PeerSchema = z.object({ peerEmail: z.email() });

const ratings = {
  impact: DimensionSchema,
  complexity: DimensionSchema,
  ownership: OwnershipSchema,
  timeliness: DimensionSchema,
};

export const CreateMarkSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(4000),
  ...ratings,
  managerEmail: z.email().nullable().optional(),
  periodStart: z.number().int().optional(),
  status: StatusSchema.default('draft'),
  tags: z
    .array(z.string().min(1).max(60))
    .default([])
    .transform((t) => [...new Set(t)]),
  peers: z
    .array(PeerSchema)
    .default([])
    .transform((p) => {
      const seen = new Set<string>();
      return p.filter((peer) => {
        if (seen.has(peer.peerEmail)) return false;
        seen.add(peer.peerEmail);
        return true;
      });
    }),
  evidence: z.array(EvidenceSchema).default([]),
  roadblocks: z.array(RoadblockSchema).default([]),
});

export const UpdateMarkSchema = CreateMarkSchema.partial();

// Summary row for the list route: mark columns + tags + peers (no evidence/roadblocks/reviews).
export const MarkSummarySchema = z.object({
  id: z.string(),
  ownerEmail: z.email(),
  title: z.string(),
  description: z.string(),
  ...ratings,
  managerEmail: z.email().nullable(),
  periodStart: z.number().int(),
  status: StatusSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  tags: z.array(z.string()),
  peers: z.array(z.email()),
});

// Full detail row: summary + evidence/roadblocks (+ reviews, added by the review schema consumer).
export const MarkSchema = MarkSummarySchema.extend({
  evidence: z.array(EvidenceSchema),
  roadblocks: z.array(RoadblockSchema),
});

export type Evidence = z.infer<typeof EvidenceSchema>;
export type Roadblock = z.infer<typeof RoadblockSchema>;
export type CreateMark = z.infer<typeof CreateMarkSchema>;
export type UpdateMark = z.infer<typeof UpdateMarkSchema>;
export type MarkSummary = z.infer<typeof MarkSummarySchema>;
export type Mark = z.infer<typeof MarkSchema>;
