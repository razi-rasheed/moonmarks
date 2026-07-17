import * as z from 'zod';

export const ProfileSchema = z.object({
  id: z.string(),
  email: z.email(),
  sub: z.string(),
  displayName: z.string().min(1).max(120),
  managerEmail: z.email().nullable(),
  cadenceAnchor: z.number().int(),
  cadenceIntervalDays: z.number().int().min(1).max(365),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export const UpdateProfileSchema = z.object({
  displayName: z.string().min(1).max(120).optional(),
  managerEmail: z.email().nullable().optional(),
  cadenceAnchor: z.number().int().optional(),
  cadenceIntervalDays: z.number().int().min(1).max(365).optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;
