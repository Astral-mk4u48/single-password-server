import crypto from "crypto";
import { NextResponse } from "next/server";
import { createRequestLogger } from "@/lib/server/logger";
import {
  getUptimeSeconds,
  isShuttingDown,
  registerShutdownHandlers,
} from "@/lib/server/shutdown";
import { hashPasswordScrypt, verifyPasswordScrypt } from "@/lib/server/crypto-server";

export const dynamic = "force-dynamic";

export async function GET() {
  registerShutdownHandlers();
  const requestId = crypto.randomUUID();
  const log = createRequestLogger(requestId, "/api/healthz");

  if (isShuttingDown()) {
    log.warn("Readiness probe failed: server is shutting down");
    return NextResponse.json(
      {
        status: "draining",
        ready: false,
        timestamp: new Date().toISOString(),
        requestId,
      },
      { status: 503 }
    );
  }

  try {
    const probeSecret = "healthz-probe-check";
    const probeHash = await hashPasswordScrypt(probeSecret);
    const verified = await verifyPasswordScrypt(probeSecret, probeHash);

    if (!verified) {
      throw new Error("Crypto scrypt verification check failed");
    }

    log.info("Health check passed");
    return NextResponse.json(
      {
        status: "ok",
        ready: true,
        service: "single-password-server",
        version: "1.0.0",
        uptimeSeconds: getUptimeSeconds(),
        checks: {
          scrypt: "ok",
          webCrypto: typeof globalThis.crypto?.subtle !== "undefined" ? "ok" : "unavailable",
        },
        timestamp: new Date().toISOString(),
        requestId,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "X-Request-Id": requestId,
        },
      }
    );
  } catch (error) {
    log.error({ err: error }, "Health check failed");
    return NextResponse.json(
      {
        status: "degraded",
        ready: false,
        timestamp: new Date().toISOString(),
        requestId,
      },
      { status: 503 }
    );
  }
}
