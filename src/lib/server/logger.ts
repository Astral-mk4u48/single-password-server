import pino from "pino";
import { getServerEnv } from "./env";

const env = getServerEnv();

export const logger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: "single-password-server",
  },
  redact: {
    paths: [
      "password",
      "submittedPassword",
      "totpSecret",
      "masterMfaSecret",
      "*.password",
      "*.totpSecret",
      "req.headers.authorization",
    ],
    censor: "[REDACTED]",
  },
});

export function createRequestLogger(requestId: string, route: string) {
  return logger.child({ requestId, route });
}
