import { z } from 'zod';
import { idSchema } from './common.js';
import { locationKindSchema } from './enums.js';

const named = z.object({ id: idSchema, name: z.string() });

export const skillSchema = named;
export const marketSchema = named;
export const sourceSchema = named;
export const companySchema = named.extend({ companySizeId: idSchema.nullable() });
export const companySizeSchema = z.object({
  id: idSchema,
  label: z.string(),
  minEmployees: z.number().int(),
  maxEmployees: z.number().int().nullable(),
});

// path is the display trail, nearest parent first (e.g. Brooklyn, New York City, ...).
export const locationSchema = named.extend({ kind: locationKindSchema, path: z.array(z.string()) });
export type Location = z.infer<typeof locationSchema>;
