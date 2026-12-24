import { z } from 'zod';

export const idSchema = z.number().int().positive();
export type Id = z.infer<typeof idSchema>;

export const idParamsSchema = z.object({ id: z.coerce.number().int().positive() });

export const dateSchema = z.iso.date();
export const timestampSchema = z.iso.datetime({ offset: true });

export const searchQuerySchema = z.object({ q: z.string().trim().max(200).optional() });

export const cursorQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

// PATCH bodies: every field optional, but at least one present.
export function patchOf<T extends z.ZodRawShape>(shape: z.ZodObject<T>) {
  return shape.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
}
