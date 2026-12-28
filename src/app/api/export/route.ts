import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  formatAutheliaUsersYaml,
  formatCaddyForwardAuth,
  formatVaultCsv,
  formatVaultJson,
} from "@/lib/exporters";
import { exportRequestSchema } from "@/lib/validation";
import { sha256Fingerprint } from "@/lib/server/crypto-server";
import { createRequestLogger } from "@/lib/server/logger";
import {
  checkRateLimit,
  extractClientIp,
  rateLimitHeaders,
} from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const log = createRequestLogger(requestId, "/api/export");
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`export:${ip}`, 60);

  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded for vault export.", requestId },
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

  const parsed = exportRequestSchema.safeParse(body);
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

  const { format, ownerEmail, accounts } = parsed.data;

  let content = "";
  let filename = "onepasswordserver-vault.json";
  let mimeType = "application/json";

  switch (format) {
    case "authelia-yaml":
      content = formatAutheliaUsersYaml(accounts, ownerEmail);
      filename = "users_database.yml";
      mimeType = "text/yaml";
      break;
    case "caddy-auth":
      content = formatCaddyForwardAuth(accounts);
      filename = "Caddyfile.sso";
      mimeType = "text/plain";
      break;
    case "csv":
      content = formatVaultCsv(accounts);
      filename = "onepasswordserver-vault.csv";
      mimeType = "text/csv";
      break;
    case "json":
    default:
      content = formatVaultJson(accounts, ownerEmail);
      filename = "onepasswordserver-vault.json";
      mimeType = "application/json";
      break;
  }

  const checksum = sha256Fingerprint(content);
  const byteSize = Buffer.byteLength(content, "utf8");

  log.info(
    { format, accountCount: accounts.length, byteSize },
    "Generated vault export payload"
  );

  return NextResponse.json(
    {
      format,
      filename,
      mimeType,
      content,
      checksum,
      byteSize,
      exportedAt: new Date().toISOString(),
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
