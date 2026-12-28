import { beforeEach, describe, expect, it } from "vitest";
import { GET as healthzGet } from "@/app/api/healthz/route";
import { POST as hashPost } from "@/app/api/crypto/hash/route";
import { POST as verifyPost } from "@/app/api/auth/verify/route";
import { POST as exportPost } from "@/app/api/export/route";
import { POST as mfaVerifyPost } from "@/app/api/mfa/verify/route";
import { generateTotpCode, generateTotpSecret } from "@/lib/totp";
import { resetRateLimitStore } from "@/lib/server/rate-limit";

describe("API integration routes", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("GET /api/healthz returns 200 ready payload", async () => {
    const res = await healthzGet();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.ready).toBe(true);
    expect(data.checks.scrypt).toBe("ok");
  });

  it("POST /api/crypto/hash hashes password and POST /api/auth/verify validates login + TOTP", async () => {
    const secret = generateTotpSecret();
    const { code } = await generateTotpCode(secret);

    const hashReq = new Request("http://localhost/api/crypto/hash", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "Forge-Branch-72$Packet!Node" }),
    });
    const hashRes = await hashPost(hashReq);
    expect(hashRes.status).toBe(200);
    const hashBody = await hashRes.json();
    expect(hashBody.hash).toMatch(/^\$scrypt\$ln=14,r=8,p=1\$/);
    expect(hashBody.fingerprint).toHaveLength(64);

    // Valid login + TOTP
    const okReq = new Request("http://localhost/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountName: "Forgejo Self-Hosted",
        expectedUsername: "pavan",
        submittedUsername: "pavan",
        passwordHash: hashBody.hash,
        submittedPassword: "Forge-Branch-72$Packet!Node",
        totpSecret: secret,
        submittedTotp: code,
      }),
    });
    const okRes = await verifyPost(okReq);
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.verified).toBe(true);
    expect(okBody.checks.password).toBe(true);
    expect(okBody.checks.accountMfa).toBe("passed");

    // Wrong password rejected cleanly
    const badReq = new Request("http://localhost/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountName: "Forgejo Self-Hosted",
        expectedUsername: "pavan",
        submittedUsername: "pavan",
        passwordHash: hashBody.hash,
        submittedPassword: "WrongPassword999!",
        totpSecret: secret,
        submittedTotp: code,
      }),
    });
    const badRes = await verifyPost(badReq);
    expect(badRes.status).toBe(200);
    const badBody = await badRes.json();
    expect(badBody.verified).toBe(false);
    expect(badBody.checks.password).toBe(false);
  });

  it("POST /api/mfa/verify validates Zod schema and TOTP token", async () => {
    const secret = generateTotpSecret();
    const { code } = await generateTotpCode(secret);

    const validRes = await mfaVerifyPost(
      new Request("http://localhost/api/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, code }),
      })
    );
    expect(validRes.status).toBe(200);
    expect((await validRes.json()).valid).toBe(true);

    const invalidRes = await mfaVerifyPost(
      new Request("http://localhost/api/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, code: "not6" }),
      })
    );
    expect(invalidRes.status).toBe(400);
  });

  it("POST /api/export generates Authelia YAML with SHA-256 checksum", async () => {
    const res = await exportPost(
      new Request("http://localhost/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "authelia-yaml",
          ownerEmail: "pavan@homelab.internal",
          accounts: [
            {
              id: "1",
              name: "Nextcloud",
              category: "cloud-storage",
              url: "https://cloud.homelab.internal",
              username: "pavan.cloud",
              password: "Harbor-Sync-58@Cluster&Vault",
              totpSecret: "MZXW6YTBOI4GC43FOJ2WY3DF",
              ssoGroup: "cloud-storage",
              notes: "Primary storage",
              passwordHash: "$scrypt$ln=14,r=8,p=1$c2FsdA==$aGFzaA==",
              passwordFingerprint: "abcdef",
              lastVerifiedAt: null,
              createdAt: "2026-12-28T00:00:00.000Z",
              updatedAt: "2026-12-28T00:00:00.000Z",
            },
          ],
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.filename).toBe("users_database.yml");
    expect(data.checksum).toHaveLength(64);
    expect(data.content).toContain("cloud-storage");
  });

  it("enforces per-IP rate limiting with HTTP 429 and Retry-After header", async () => {
    const secret = generateTotpSecret();
    const { code } = await generateTotpCode(secret);
    let lastStatus = 200;
    let retryAfter: string | null = null;

    for (let i = 0; i < 42; i++) {
      const res = await mfaVerifyPost(
        new Request("http://localhost/api/mfa/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "198.51.100.42",
          },
          body: JSON.stringify({ secret, code }),
        })
      );
      lastStatus = res.status;
      retryAfter = res.headers.get("Retry-After");
    }

    expect(lastStatus).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });
});
