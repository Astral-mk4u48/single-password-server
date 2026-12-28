"use client";

import { useState } from "react";
import { IconAlertCircle, IconKey, IconLockOpen } from "@tabler/icons-react";
import {
  decryptVaultWithPassword,
  decryptVaultWithRecoveryKey,
} from "@/lib/crypto";
import { verifyTotpCode } from "@/lib/totp";
import type { EncryptedVaultEnvelope, VaultPayload } from "@/lib/types";
import { BrandMark } from "./BrandMark";

interface VaultLockScreenProps {
  envelope: EncryptedVaultEnvelope;
  masterMfaEnabled: boolean;
  onOpenVault: (
    payload: VaultPayload,
    masterPassword: string,
    wasRecovered: boolean
  ) => Promise<void>;
}

export function VaultLockScreen({
  envelope,
  masterMfaEnabled,
  onOpenVault,
}: VaultLockScreenProps) {
  const [mode, setMode] = useState<"password" | "recover">("password");
  const [passwordInput, setPasswordInput] = useState("");
  const [totpInput, setTotpInput] = useState("");
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handlePasswordOpen(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      const plaintext = await decryptVaultWithPassword(envelope, passwordInput);
      const payload = JSON.parse(plaintext) as VaultPayload;

      if (payload.masterMfaEnabled && payload.masterMfaSecret) {
        const cleaned = totpInput.trim();
        const isBackup = payload.backupCodes.includes(cleaned.toUpperCase());
        const isValidTotp = await verifyTotpCode(payload.masterMfaSecret, cleaned);

        if (!isValidTotp && !isBackup) {
          throw new Error(
            "Invalid 6-digit Master MFA code or backup code. Enter a current token."
          );
        }
      }

      await onOpenVault(payload, passwordInput, false);
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes("MFA")
          ? err.message
          : "Incorrect master password. Verify spelling or use your Recovery Key."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRecoverySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPasswordInput.length < 12) {
      setError("New master password must be at least 12 characters.");
      return;
    }
    if (newPasswordInput !== confirmNewPassword) {
      setError("New master password and confirmation do not match.");
      return;
    }

    setBusy(true);
    try {
      const plaintext = await decryptVaultWithRecoveryKey(
        envelope,
        recoveryKeyInput
      );
      const payload = JSON.parse(plaintext) as VaultPayload;
      await onOpenVault(payload, newPasswordInput, true);
    } catch {
      setError(
        "Recovery key could not unwrap the vault key. Check all 5 key segments."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-popover">
        <div className="flex items-center gap-3">
          <BrandMark className="h-8 w-8" />
          <div>
            <h1 className="text-base font-semibold text-ink">
              OnePasswordServer Vault Locked
            </h1>
            <p className="text-xs text-ink-muted">
              {envelope.accountCount} encrypted credential(s) protected by AES-256-GCM
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-xs text-danger"
          >
            <IconAlertCircle size={16} stroke={1.5} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {mode === "password" ? (
          <form onSubmit={handlePasswordOpen} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="lock-master-pw"
                className="block text-xs font-medium text-ink-secondary"
              >
                Master Password
              </label>
              <input
                id="lock-master-pw"
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter vault master password"
                required
                autoFocus
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {masterMfaEnabled && (
              <div>
                <label
                  htmlFor="lock-master-totp"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Master 2FA Code (or Backup Code)
                </label>
                <input
                  id="lock-master-totp"
                  type="text"
                  value={totpInput}
                  onChange={(e) => setTotpInput(e.target.value)}
                  placeholder="6-digit TOTP or XXXX-XXXX backup code"
                  required
                  className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover disabled:opacity-60"
            >
              <IconLockOpen size={16} stroke={1.5} />
              <span>{busy ? "Decrypting..." : "Open Vault"}</span>
            </button>

            <div className="border-t border-border pt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setMode("recover");
                  setError(null);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                Forgot Master Password? Recover with Recovery Key
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRecoverySubmit} className="mt-5 space-y-4">
            <p className="text-xs text-ink-muted">
              Enter your Emergency Recovery Key to unwrap the AES-256-GCM data key and set a new
              Master Password.
            </p>

            <div>
              <label
                htmlFor="recover-key"
                className="block text-xs font-medium text-ink-secondary"
              >
                Recovery Key
              </label>
              <input
                id="recover-key"
                type="text"
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="OPS-XXXX-XXXX-XXXX-XXXX-XXXX"
                required
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="recover-new-pw"
                className="block text-xs font-medium text-ink-secondary"
              >
                New Master Password (12+ chars)
              </label>
              <input
                id="recover-new-pw"
                type="password"
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                required
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="recover-confirm-pw"
                className="block text-xs font-medium text-ink-secondary"
              >
                Confirm New Master Password
              </label>
              <input
                id="recover-confirm-pw"
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover disabled:opacity-60"
            >
              <IconKey size={16} stroke={1.5} />
              <span>{busy ? "Recovering..." : "Recover Vault & Reset Password"}</span>
            </button>

            <div className="border-t border-border pt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setMode("password");
                  setError(null);
                }}
                className="text-xs font-medium text-ink-secondary hover:text-ink"
              >
                Back to Master Password login
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
