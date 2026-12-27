import { z } from 'zod';

const envSchema = z.object({
  CORE_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
});

export type Config = { corePort: number; databaseUrl: string };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return { corePort: parsed.CORE_PORT, databaseUrl: parsed.DATABASE_URL };
}
