import crypto from "crypto";
import { NextResponse } from "next/server";
import { evaluatePasswordStrength } from "@/lib/crypto";
import { hashPasswordRequestSchema } from "@/lib/validation";
import {
  hashPasswordScrypt,
  sha256Fingerprint,
} from "@/lib/server/crypto-server";
import { createRequestLogger } from "@/lib/server/logger";
import {
  checkRateLimit,
  extractClientIp,
  rateLimitHeaders,
} from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const log = createRequestLogger(requestId, "/api/crypto/hash");
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`hash:${ip}`);

  if (!limit.allowed) {
    log.warn({ ip }, "Rate limit exceeded on password hash endpoint");
    return NextResponse.json(
      { error: "Too many requests. Wait before hashing another credential.", requestId },
      { status: 429, headers: { ...rateLimitHeaders(limit), "X-Request-Id": requestId } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload", requestId },
      { status: 400, headers: { ...rateLimitHeaders(limit), "X-Request-Id": requestId } }
    );
  }

  const parsed = hashPasswordRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.flatten().fieldErrors,
        requestId,
      },
      { status: 400, headers: { ...rateLimitHeaders(limit), "X-Request-Id": requestId } }
    );
  }

  const started = Date.now();
  const [hash, fingerprint, strength] = await Promise.all([
    hashPasswordScrypt(parsed.data.password),
    Promise.resolve(sha256Fingerprint(parsed.data.password)),
    Promise.resolve(evaluatePasswordStrength(parsed.data.password)),
  ]);

  log.info(
    { entropyBits: strength.entropyBits, durationMs: Date.now() - started },
    "Computed scrypt credential hash"
  );

  return NextResponse.json(
    {
      hash,
      fingerprint,
      strength,
      requestId,
    },
    {
      status: 200,
      headers: {
        ...rateLimitHeaders(limit),
        "Cache-Control": "no-store",
        "X-Request-Id": requestId,
      },
    }
  );
}
