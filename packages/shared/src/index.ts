import * as z from 'zod';

export const CreateItemSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  value: z.number().int().min(0),
});

export const ItemSchema = CreateItemSchema.extend({
  id: z.string(),
  createdAt: z.number().int(),
});

export type CreateItem = z.infer<typeof CreateItemSchema>;
export type Item = z.infer<typeof ItemSchema>;
