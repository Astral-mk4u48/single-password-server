import crypto from "crypto";
import { NextResponse } from "next/server";
import { verifyTotpCode } from "@/lib/totp";
import { mfaVerifyRequestSchema } from "@/lib/validation";
import { createRequestLogger } from "@/lib/server/logger";
import {
  checkRateLimit,
  extractClientIp,
  rateLimitHeaders,
} from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const log = createRequestLogger(requestId, "/api/mfa/verify");
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`mfa:${ip}`, 40);

  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded for MFA verification.", requestId },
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

  const parsed = mfaVerifyRequestSchema.safeParse(body);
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

  const valid = await verifyTotpCode(parsed.data.secret, parsed.data.code);
  log.info({ valid }, "Verified TOTP MFA code");

  return NextResponse.json(
    { valid, checkedAt: new Date().toISOString(), requestId },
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
