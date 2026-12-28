import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "@/lib/totp";

describe("RFC 6238 TOTP authenticator", () => {
  it("matches RFC 6238 SHA-1 test vector for timestamp 59s", async () => {
    // RFC 6238 ASCII secret "12345678901234567890" encoded in Base32
    const secret = base32Encode(new TextEncoder().encode("12345678901234567890"));
    expect(base32Decode(secret)).toEqual(
      new TextEncoder().encode("12345678901234567890")
    );

    const result = await generateTotpCode(secret, 59_000, 30, 8);
    expect(result.code).toBe("94287082");
  });

  it("generates and verifies 6-digit TOTP codes within +/-1 drift window", async () => {
    const secret = generateTotpSecret();
    const now = 1_766_900_000_000;
    const current = await generateTotpCode(secret, now);
    expect(current.code).toMatch(/^\d{6}$/);

    expect(await verifyTotpCode(secret, current.code, 1, now)).toBe(true);
    expect(await verifyTotpCode(secret, current.code, 1, now + 30_000)).toBe(true);
    expect(await verifyTotpCode(secret, current.code, 1, now + 120_000)).toBe(false);
    expect(await verifyTotpCode(secret, "000000", 0, now)).toBe(
      current.code === "000000"
    );
  });

  it("builds valid otpauth URI and backup codes", () => {
    const uri = buildOtpAuthUri({
      issuer: "Forgejo",
      accountName: "pavan",
      secret: "JBSWY3DPEHPK3PXP",
    });
    expect(uri).toContain("otpauth://totp/Forgejo%3Apavan?secret=JBSWY3DPEHPK3PXP");

    const codes = generateBackupCodes(8);
    expect(codes).toHaveLength(8);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    }
  });
});
