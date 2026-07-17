import * as z from 'zod';
import { DimensionSchema, OwnershipSchema, RoleSchema } from './dimensions';

export const UpsertReviewSchema = z.object({
  impact: DimensionSchema,
  complexity: DimensionSchema,
  ownership: OwnershipSchema,
  timeliness: DimensionSchema,
  comment: z.string().max(2000).optional(),
});

export const ReviewSchema = UpsertReviewSchema.extend({
  id: z.string(),
  markId: z.string(),
  ownerEmail: z.email(),
  reviewerEmail: z.email(),
  role: RoleSchema,
  reviewedAt: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export type UpsertReview = z.infer<typeof UpsertReviewSchema>;
export type Review = z.infer<typeof ReviewSchema>;
