import { describe, expect, it } from "vitest";
import {
  decryptVaultWithPassword,
  decryptVaultWithRecoveryKey,
  encryptVaultEnvelope,
  evaluatePasswordStrength,
  generateRecoveryKey,
  generateSecurePassword,
  sha256Hex,
} from "@/lib/crypto";
import {
  formatAutheliaUsersYaml,
  formatCaddyForwardAuth,
  formatVaultCsv,
  formatVaultJson,
} from "@/lib/exporters";
import type { VaultAccount } from "@/lib/types";

describe("AES-256-GCM envelope encryption and recovery key wrap", () => {
  it("encrypts and decrypts via master password and recovery key independently", async () => {
    const recoveryKey = generateRecoveryKey();
    expect(recoveryKey).toMatch(/^OPS(-[A-Z2-9]{4}){5}$/);

    const payload = JSON.stringify({
      ownerEmail: "pavan@homelab.internal",
      accounts: [{ name: "Forgejo", username: "pavan" }],
    });

    const envelope = await encryptVaultEnvelope({
      plaintextJson: payload,
      masterPassword: "Primary-Master-Password-99!",
      recoveryKey,
      accountCount: 1,
    });

    expect(envelope.format).toBe("onepasswordserver-vault");
    expect(envelope.cipher).toBe("AES-256-GCM");
    expect(envelope.ciphertext).not.toContain("Forgejo");

    const fromPassword = await decryptVaultWithPassword(
      envelope,
      "Primary-Master-Password-99!"
    );
    expect(fromPassword).toBe(payload);

    const fromRecovery = await decryptVaultWithRecoveryKey(envelope, recoveryKey);
    expect(fromRecovery).toBe(payload);

    await expect(
      decryptVaultWithPassword(envelope, "Wrong-Master-Password")
    ).rejects.toThrow();

    await expect(
      decryptVaultWithRecoveryKey(envelope, "OPS-AAAA-BBBB-CCCC-DDDD-EEEE")
    ).rejects.toThrow();
  });

  it("generates high-entropy passwords and scores weak credentials accurately", async () => {
    const generated = generateSecurePassword({ mode: "random", length: 24 });
    expect(generated.length).toBe(24);
    const strong = evaluatePasswordStrength(generated);
    expect(strong.score).toBeGreaterThanOrEqual(3);
    expect(strong.entropyBits).toBeGreaterThanOrEqual(80);

    const passphrase = generateSecurePassword({ mode: "passphrase", wordCount: 5 });
    expect(passphrase.split("-").length).toBe(6);

    const weak = evaluatePasswordStrength("password");
    expect(weak.tier).toBe("Weak");
    expect(weak.warnings.length).toBeGreaterThan(0);

    const digest = await sha256Hex("repeatable-check");
    expect(digest).toHaveLength(64);
  });
});

describe("Self-hosted SSO and backup exporters", () => {
  const sampleAccounts: VaultAccount[] = [
    {
      id: "acc-1",
      name: "Stalwart Mail",
      category: "email",
      url: "https://mail.homelab.internal",
      username: "pavan@homelab.internal",
      password: "Secret,With\"Quotes!99",
      totpSecret: "JBSWY3DPEHPK3PXP",
      ssoGroup: "mail-users",
      notes: "Primary mail, port 993",
      passwordHash: "$scrypt$ln=14,r=8,p=1$c2FsdA==$aGFzaA==",
      passwordFingerprint: "abc123",
      lastVerifiedAt: null,
      createdAt: "2026-12-28T00:00:00.000Z",
      updatedAt: "2026-12-28T00:00:00.000Z",
    },
  ];

  it("formats Authelia YAML, Caddyfile, JSON, and escaped CSV", () => {
    const yaml = formatAutheliaUsersYaml(sampleAccounts, "pavan@homelab.internal");
    expect(yaml).toContain("users:");
    expect(yaml).toContain("mail-users");
    expect(yaml).toContain("policy: two_factor");

    const caddy = formatCaddyForwardAuth(sampleAccounts);
    expect(caddy).toContain("mail.homelab.internal");
    expect(caddy).toContain("import ops_sso_gate");

    const csv = formatVaultCsv(sampleAccounts);
    expect(csv).toContain('"Secret,With""Quotes!99"');

    const json = JSON.parse(formatVaultJson(sampleAccounts, "pavan@homelab.internal"));
    expect(json.totalAccounts).toBe(1);
    expect(json.accounts[0].name).toBe("Stalwart Mail");
  });
});
