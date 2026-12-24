import { z } from 'zod';

const envSchema = z.object({
  CORE_PORT: z.coerce.number().int().positive().default(4000),
});

export type Config = { corePort: number };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return { corePort: parsed.CORE_PORT };
}
