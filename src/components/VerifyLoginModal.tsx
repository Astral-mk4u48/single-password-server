"use client";

import { useEffect, useState } from "react";
import {
  IconAlertCircle,
  IconCheck,
  IconLogin2,
  IconShieldCheck,
  IconX,
} from "@tabler/icons-react";
import { generateTotpCode } from "@/lib/totp";
import type { VaultAccount } from "@/lib/types";

interface VerifyLoginModalProps {
  open: boolean;
  accounts: VaultAccount[];
  initialAccountId: string | null;
  masterMfaEnabled: boolean;
  masterMfaSecret: string | null;
  onClose: () => void;
  onVerified: (accountId: string, verifiedAt: string, passed: boolean, detail: string) => void;
}

interface VerificationReport {
  verified: boolean;
  verifiedAt: string;
  latencyMs: number;
  checks: {
    username: boolean;
    password: boolean;
    accountMfa: "passed" | "failed" | "not_configured";
    masterMfa: "passed" | "failed" | "not_configured";
  };
  failureReasons: string[];
}

export function VerifyLoginModal({
  open,
  accounts,
  initialAccountId,
  masterMfaEnabled,
  masterMfaSecret,
  onClose,
  onVerified,
}: VerifyLoginModalProps) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [masterTotpCode, setMasterTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? accounts[0] ?? null;

  useEffect(() => {
    if (!open) return;
    const target =
      accounts.find((a) => a.id === initialAccountId) ?? accounts[0] ?? null;
    if (target) {
      setSelectedId(target.id);
      setUsername(target.username);
      setPassword("");
      setTotpCode("");
      setMasterTotpCode("");
    }
    setReport(null);
    setError(null);
  }, [open, initialAccountId, accounts]);

  if (!open) return null;

  async function handleAutofillStored() {
    if (!selectedAccount) return;
    setUsername(selectedAccount.username);
    setPassword(selectedAccount.password);
    if (selectedAccount.totpSecret) {
      const live = await generateTotpCode(selectedAccount.totpSecret);
      setTotpCode(live.code);
    }
    if (masterMfaEnabled && masterMfaSecret) {
      const masterLive = await generateTotpCode(masterMfaSecret);
      setMasterTotpCode(masterLive.code);
    }
    setReport(null);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAccount) return;

    setSubmitting(true);
    setError(null);
    setReport(null);

    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountName: selectedAccount.name,
          expectedUsername: selectedAccount.username,
          submittedUsername: username,
          passwordHash: selectedAccount.passwordHash,
          submittedPassword: password,
          totpSecret: selectedAccount.totpSecret,
          submittedTotp: totpCode,
          masterMfaSecret: masterMfaEnabled ? masterMfaSecret : null,
          submittedMasterTotp: masterTotpCode,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Verification request failed");
      }

      setReport(data);
      onVerified(
        selectedAccount.id,
        data.verifiedAt,
        data.verified,
        data.verified
          ? `Verified login in ${data.latencyMs}ms`
          : data.failureReasons.join("; ")
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete server-side credential verification."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-overlay-in flex max-h-[90svh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2
              id="verify-login-title"
              className="text-base font-semibold text-ink"
            >
              Verify Application Login
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Test stored scrypt hashes and live RFC 6238 TOTP codes against the server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <IconX size={18} stroke={1.5} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-6 py-4"
        >
          {accounts.length === 0 ? (
            <div className="rounded-md border border-border bg-surface-subtle p-4 text-sm text-ink-muted">
              No accounts in vault yet. Add an account first to verify login credentials.
            </div>
          ) : (
            <>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label
                    htmlFor="verify-account"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Target Application
                  </label>
                  <select
                    id="verify-account"
                    value={selectedAccount?.id ?? ""}
                    onChange={(e) => {
                      const next = accounts.find((a) => a.id === e.target.value);
                      setSelectedId(e.target.value);
                      if (next) setUsername(next.username);
                      setPassword("");
                      setTotpCode("");
                      setReport(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.username})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleAutofillStored}
                  className="inline-flex min-h-10 items-center rounded-md border border-border bg-surface-subtle px-3 text-xs font-medium text-accent whitespace-nowrap hover:bg-accent-soft"
                >
                  Fill Stored Creds
                </button>
              </div>

              <div>
                <label
                  htmlFor="verify-username"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Username or Email
                </label>
                <input
                  id="verify-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="verify-password"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Password
                </label>
                <input
                  id="verify-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password to check against scrypt hash"
                  required
                  className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              {selectedAccount?.totpSecret && (
                <div>
                  <label
                    htmlFor="verify-totp"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Application 6-Digit TOTP Code
                  </label>
                  <input
                    id="verify-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm tracking-wider text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              {masterMfaEnabled && masterMfaSecret && (
                <div>
                  <label
                    htmlFor="verify-master-totp"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Vault Master 2FA Code
                  </label>
                  <input
                    id="verify-master-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={masterTotpCode}
                    onChange={(e) => setMasterTotpCode(e.target.value)}
                    placeholder="Required because Master MFA is active"
                    className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger"
                >
                  <IconAlertCircle size={18} stroke={1.5} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {report && (
                <div
                  role="status"
                  className={`rounded-md border p-3.5 text-sm ${
                    report.verified
                      ? "border-success bg-success-soft text-success"
                      : "border-danger bg-danger-soft text-danger"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {report.verified ? (
                        <IconShieldCheck size={18} stroke={1.5} />
                      ) : (
                        <IconAlertCircle size={18} stroke={1.5} />
                      )}
                      {report.verified
                        ? "Credentials verified"
                        : "Verification failed"}
                    </span>
                    <span className="font-mono text-xs">{report.latencyMs}ms</span>
                  </div>

                  <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center justify-between rounded-xs bg-surface/80 px-2 py-1 text-ink">
                      <span>Username</span>
                      <span className="font-mono font-semibold">
                        {report.checks.username ? "MATCH" : "MISMATCH"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xs bg-surface/80 px-2 py-1 text-ink">
                      <span>Scrypt Hash</span>
                      <span className="font-mono font-semibold">
                        {report.checks.password ? "MATCH" : "MISMATCH"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xs bg-surface/80 px-2 py-1 text-ink">
                      <span>App TOTP</span>
                      <span className="font-mono font-semibold uppercase">
                        {report.checks.accountMfa.replace("_", " ")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xs bg-surface/80 px-2 py-1 text-ink">
                      <span>Master MFA</span>
                      <span className="font-mono font-semibold uppercase">
                        {report.checks.masterMfa.replace("_", " ")}
                      </span>
                    </div>
                  </dl>

                  {report.failureReasons.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs">
                      {report.failureReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-10 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover disabled:opacity-60"
                >
                  {submitting ? (
                    <span>Verifying...</span>
                  ) : report?.verified ? (
                    <>
                      <IconCheck size={16} stroke={1.5} />
                      <span>Verify Again</span>
                    </>
                  ) : (
                    <>
                      <IconLogin2 size={16} stroke={1.5} />
                      <span>Verify Login</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
