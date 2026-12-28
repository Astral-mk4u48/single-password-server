import crypto from "crypto";
import { NextResponse } from "next/server";
import { verifyTotpCode } from "@/lib/totp";
import { verifyLoginRequestSchema } from "@/lib/validation";
import {
  timingSafeStringEqual,
  verifyPasswordScrypt,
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
  const log = createRequestLogger(requestId, "/api/auth/verify");
  const ip = extractClientIp(request);
  // Tighter rate limit on credential verification to deter brute-force attempts
  const limit = checkRateLimit(`verify:${ip}`, 40);

  if (!limit.allowed) {
    log.warn({ ip }, "Rate limit exceeded on login verification");
    return NextResponse.json(
      { error: "Too many verification attempts. Pause and try again shortly.", requestId },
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

  const parsed = verifyLoginRequestSchema.safeParse(body);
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
  const data = parsed.data;

  const usernameMatched = timingSafeStringEqual(
    data.expectedUsername.toLowerCase(),
    data.submittedUsername.toLowerCase()
  );

  const passwordMatched = await verifyPasswordScrypt(
    data.submittedPassword,
    data.passwordHash
  );

  const accountMfaRequired = Boolean(data.totpSecret);
  const accountMfaMatched = data.totpSecret
    ? await verifyTotpCode(data.totpSecret, data.submittedTotp ?? "")
    : true;

  const masterMfaRequired = Boolean(data.masterMfaSecret);
  const masterMfaMatched = data.masterMfaSecret
    ? await verifyTotpCode(data.masterMfaSecret, data.submittedMasterTotp ?? "")
    : true;

  const verified =
    usernameMatched && passwordMatched && accountMfaMatched && masterMfaMatched;

  const failureReasons: string[] = [];
  if (!usernameMatched) failureReasons.push("Username does not match stored account");
  if (!passwordMatched) failureReasons.push("Password hash check failed");
  if (accountMfaRequired && !accountMfaMatched) {
    failureReasons.push("Application 6-digit TOTP code is invalid or expired");
  }
  if (masterMfaRequired && !masterMfaMatched) {
    failureReasons.push("Vault Master MFA code is invalid or expired");
  }

  const latencyMs = Date.now() - started;

  log.info(
    {
      accountName: data.accountName,
      verified,
      accountMfaRequired,
      masterMfaRequired,
      latencyMs,
    },
    "Completed credential login verification"
  );

  return NextResponse.json(
    {
      verified,
      verifiedAt: new Date().toISOString(),
      latencyMs,
      checks: {
        username: usernameMatched,
        password: passwordMatched,
        accountMfa: accountMfaRequired ? (accountMfaMatched ? "passed" : "failed") : "not_configured",
        masterMfa: masterMfaRequired ? (masterMfaMatched ? "passed" : "failed") : "not_configured",
      },
      failureReasons,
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
