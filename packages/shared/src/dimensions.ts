import * as z from 'zod';

export const DimensionSchema = z.number().int().min(1).max(4);
export const OwnershipSchema = z.enum(['self-initiated', 'top-down', 'mixed']);
export const StatusSchema = z.enum(['draft', 'submitted']);
export const RoleSchema = z.enum(['manager', 'peer']);

export type Ownership = z.infer<typeof OwnershipSchema>;
export type MarkStatus = z.infer<typeof StatusSchema>;
export type ReviewerRole = z.infer<typeof RoleSchema>;
