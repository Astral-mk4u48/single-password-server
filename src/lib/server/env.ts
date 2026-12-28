import { serverEnvSchema } from "@/lib/validation";

let cachedEnv: ReturnType<typeof serverEnvSchema.parse> | null = null;

export function getServerEnv() {
  if (!cachedEnv) {
    cachedEnv = serverEnvSchema.parse({
      LOG_LEVEL: process.env.LOG_LEVEL,
      OPS_AUTH_PEPPER: process.env.OPS_AUTH_PEPPER,
      RATE_LIMIT_WINDOW_MS: process.env.RATE_LIMIT_WINDOW_MS,
      RATE_LIMIT_MAX_REQUESTS: process.env.RATE_LIMIT_MAX_REQUESTS,
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    });
  }
  return cachedEnv;
}
