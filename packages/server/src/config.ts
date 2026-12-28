import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const defaultStorageDir = fileURLToPath(new URL('../../../data/blobs', import.meta.url));
const defaultProfileDir = fileURLToPath(new URL('../../../data/browser-profile', import.meta.url));
const machineTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const envSchema = z.object({
  CORE_PORT: z.coerce.number().int().positive().default(4000),
  // Only Compose sets 0.0.0.0, inside Core's container; it publishes the port on the host's 127.0.0.1.
  CORE_HOST: z.string().min(1).default('127.0.0.1'),
  DATABASE_URL: z.url(),
  OLLAMA_URL: z.url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().min(1).default('qwen3:4b'),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  STORAGE_DIR: z.string().min(1).default(defaultStorageDir),
  SCHEDULE_TZ: z.string().refine(isTimeZone, 'Unknown time zone').default(machineTimeZone),
  // Dry run stays on unless explicitly turned off (Q48).
  APPLY_DRY_RUN: z.enum(['true', 'false']).default('true'),
  APPLY_HUMAN_WAIT_MINUTES: z.coerce.number().positive().default(30),
  // Chromium keeps cookies and sign-ins here between applies (Q36).
  APPLY_PROFILE_DIR: z.string().min(1).default(defaultProfileDir),
  // Apply → Core internal routes. Optional here; the Apply worker refuses to start without a token.
  CORE_URL: z.url().optional(),
  // `CORE_SERVICE_TOKEN=` with nothing after it means unset.
  CORE_SERVICE_TOKEN: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'CORE_SERVICE_TOKEN must be at least 32 characters').optional(),
  ),
});

export type Config = {
  corePort: number;
  coreHost: string;
  databaseUrl: string;
  ollama: { baseUrl: string; model: string; timeoutMs: number };
  storageDir: string;
  scheduleTimeZone: string;
  apply: { dryRun: boolean; humanWaitMs: number; profileDir: string };
  core: { url: string; serviceToken: string | undefined };
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(env);
  return {
    corePort: e.CORE_PORT,
    coreHost: e.CORE_HOST,
    databaseUrl: e.DATABASE_URL,
    ollama: { baseUrl: e.OLLAMA_URL, model: e.OLLAMA_MODEL, timeoutMs: e.OLLAMA_TIMEOUT_MS },
    storageDir: e.STORAGE_DIR,
    scheduleTimeZone: e.SCHEDULE_TZ,
    apply: { dryRun: e.APPLY_DRY_RUN !== 'false', humanWaitMs: e.APPLY_HUMAN_WAIT_MINUTES * 60_000, profileDir: e.APPLY_PROFILE_DIR },
    core: { url: e.CORE_URL ?? `http://127.0.0.1:${e.CORE_PORT}`, serviceToken: e.CORE_SERVICE_TOKEN },
  };
}
