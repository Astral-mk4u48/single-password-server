"use client";

import { useState } from "react";
import {
  IconAlertCircle,
  IconCheck,
  IconDownload,
  IconHistory,
  IconKey,
  IconRefresh,
  IconShieldCheck,
  IconX,
} from "@tabler/icons-react";
import { generateBackupCodes, generateTotpSecret } from "@/lib/totp";
import type { AuditEvent } from "@/lib/types";
import { CopyButton } from "./CopyButton";
import { TotpBadge } from "./TotpBadge";

interface SecurityRecoveryModalProps {
  open: boolean;
  masterPassword: string;
  recoveryKey: string;
  masterMfaEnabled: boolean;
  masterMfaSecret: string | null;
  backupCodes: string[];
  auditEvents: AuditEvent[];
  onClose: () => void;
  onRotateMasterPassword: (newPassword: string) => Promise<void>;
  onRegenerateRecoveryKey: () => Promise<void>;
  onUpdateMasterMfa: (enabled: boolean, secret: string | null, codes: string[]) => Promise<void>;
}

type SecurityTab = "recovery" | "mfa" | "audit";

export function SecurityRecoveryModal({
  open,
  masterPassword,
  recoveryKey,
  masterMfaEnabled,
  masterMfaSecret,
  backupCodes,
  auditEvents,
  onClose,
  onRotateMasterPassword,
  onRegenerateRecoveryKey,
  onUpdateMasterMfa,
}: SecurityRecoveryModalProps) {
  const [tab, setTab] = useState<SecurityTab>("recovery");
  const [currentInput, setCurrentInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const [mfaTestCode, setMfaTestCode] = useState("");
  const [mfaTestStatus, setMfaTestStatus] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  if (!open) return null;

  async function handleRotateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordStatus(null);

    if (currentInput !== masterPassword) {
      setPasswordStatus({
        kind: "error",
        text: "Current master password does not match.",
      });
      return;
    }
    if (newPassword.length < 12) {
      setPasswordStatus({
        kind: "error",
        text: "New master password must be at least 12 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        kind: "error",
        text: "New password and confirmation do not match.",
      });
      return;
    }

    setBusy(true);
    try {
      await onRotateMasterPassword(newPassword);
      setCurrentInput("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus({
        kind: "ok",
        text: "Master password updated and AES-256-GCM key wrap re-encrypted.",
      });
    } catch (err) {
      setPasswordStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not rotate password.",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadRecoveryKit() {
    const text = [
      "OnePasswordServer Emergency Recovery Kit",
      `Generated: ${new Date().toISOString()}`,
      "",
      `Recovery Key: ${recoveryKey}`,
      "",
      "Store this file offline. If you forget your Master Password,",
      "lock the vault and choose 'Forgot Master Password?' to restore access",
      "by unwrapping the AES-256-GCM vault data key with this Recovery Key.",
    ].join("\n");

    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "onepasswordserver-recovery-kit.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleToggleMasterMfa() {
    setBusy(true);
    setMfaTestStatus(null);
    try {
      if (masterMfaEnabled) {
        await onUpdateMasterMfa(false, masterMfaSecret, backupCodes);
      } else {
        const nextSecret = masterMfaSecret ?? generateTotpSecret();
        const nextCodes =
          backupCodes.length > 0 ? backupCodes : generateBackupCodes(8);
        await onUpdateMasterMfa(true, nextSecret, nextCodes);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTestMasterMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!masterMfaSecret) return;
    setMfaTestStatus(null);

    try {
      const res = await fetch("/api/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: masterMfaSecret, code: mfaTestCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Invalid code format");
      }
      setMfaTestStatus(
        data.valid
          ? { kind: "ok", text: "Server verified 6-digit TOTP token." }
          : { kind: "error", text: "Code rejected. Check the live 6-digit token and retry." }
      );
    } catch (err) {
      setMfaTestStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Verification request failed.",
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-overlay-in flex max-h-[90svh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2
              id="security-modal-title"
              className="text-base font-semibold text-ink"
            >
              Vault Security, Recovery & MFA
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Manage forgotten-password recovery keys, vault-level 2FA, and audit logs.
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

        <div className="flex gap-2 border-b border-border px-6 py-2.5" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "recovery"}
            onClick={() => setTab("recovery")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
              tab === "recovery"
                ? "bg-accent-soft text-accent"
                : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            }`}
          >
            <IconKey size={16} stroke={1.5} />
            <span>Password & Recovery</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mfa"}
            onClick={() => setTab("mfa")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
              tab === "mfa"
                ? "bg-accent-soft text-accent"
                : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            }`}
          >
            <IconShieldCheck size={16} stroke={1.5} />
            <span>Master MFA</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "audit"}
            onClick={() => setTab("audit")}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
              tab === "audit"
                ? "bg-accent-soft text-accent"
                : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
            }`}
          >
            <IconHistory size={16} stroke={1.5} />
            <span>Audit Log ({auditEvents.length})</span>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {tab === "recovery" && (
            <>
              <div className="rounded-md border border-border bg-surface-subtle p-4">
                <div className="text-sm font-semibold text-ink">
                  Forgotten Password Recovery Key
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Your vault data key is wrapped independently by your Master Password and this
                  Recovery Key. If you forget your Master Password, use this key on the lock screen
                  to recover access and set a new password without losing accounts.
                </p>

                <div className="mt-3 rounded-sm border border-border bg-surface px-3 py-2.5 font-mono text-sm font-semibold text-ink">
                  {recoveryKey}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyButton value={recoveryKey} label="Copy Recovery Key" />
                  <button
                    type="button"
                    onClick={handleDownloadRecoveryKit}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                  >
                    <IconDownload size={16} stroke={1.5} />
                    <span>Download Kit</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onRegenerateRecoveryKey();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink-secondary whitespace-nowrap hover:bg-surface-hover hover:text-ink"
                  >
                    <IconRefresh size={16} stroke={1.5} />
                    <span>Rotate Key</span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleRotateSubmit} className="space-y-3">
                <div className="text-sm font-semibold text-ink">
                  Change Master Password
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="cur-mp"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Current Password
                    </label>
                    <input
                      id="cur-mp"
                      type="password"
                      value={currentInput}
                      onChange={(e) => setCurrentInput(e.target.value)}
                      required
                      className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-mp"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      New Password
                    </label>
                    <input
                      id="new-mp"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="confirm-mp"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Confirm New
                    </label>
                    <input
                      id="confirm-mp"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                {passwordStatus && (
                  <p
                    role="status"
                    className={`text-xs font-medium ${
                      passwordStatus.kind === "ok" ? "text-success" : "text-danger"
                    }`}
                  >
                    {passwordStatus.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-10 items-center rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover disabled:opacity-60"
                >
                  Update Master Password
                </button>
              </form>
            </>
          )}

          {tab === "mfa" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-subtle p-4">
                <div>
                  <div className="text-sm font-semibold text-ink">
                    Vault Master 2FA ({masterMfaEnabled ? "Enabled" : "Disabled"})
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Require a 6-digit RFC 6238 TOTP token when opening a locked vault or verifying
                    logins.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleToggleMasterMfa}
                  className={`inline-flex min-h-10 items-center rounded-md px-4 text-sm font-semibold whitespace-nowrap ${
                    masterMfaEnabled
                      ? "border border-border bg-surface text-danger hover:bg-danger-soft"
                      : "bg-accent text-accent-ink hover:bg-accent-hover"
                  }`}
                >
                  {masterMfaEnabled ? "Disable Master MFA" : "Enable Master MFA"}
                </button>
              </div>

              {masterMfaEnabled && masterMfaSecret && (
                <>
                  <TotpBadge secret={masterMfaSecret} size="lg" />

                  <form
                    onSubmit={handleTestMasterMfa}
                    className="flex flex-col gap-2 sm:flex-row sm:items-end"
                  >
                    <div className="flex-1">
                      <label
                        htmlFor="test-master-totp"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Test 6-Digit Master TOTP Code
                      </label>
                      <input
                        id="test-master-totp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={mfaTestCode}
                        onChange={(e) => setMfaTestCode(e.target.value)}
                        placeholder="Enter 6 digits"
                        className="mt-1 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex min-h-10 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover"
                    >
                      Verify Token
                    </button>
                  </form>

                  {mfaTestStatus && (
                    <div
                      role="status"
                      className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                        mfaTestStatus.kind === "ok"
                          ? "border-success bg-success-soft text-success"
                          : "border-danger bg-danger-soft text-danger"
                      }`}
                    >
                      {mfaTestStatus.kind === "ok" ? (
                        <IconCheck size={15} stroke={1.5} />
                      ) : (
                        <IconAlertCircle size={15} stroke={1.5} />
                      )}
                      <span>{mfaTestStatus.text}</span>
                    </div>
                  )}

                  <div className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        One-Time MFA Backup Codes
                      </span>
                      <CopyButton
                        value={backupCodes.join("\n")}
                        label="Copy Codes"
                        copiedLabel="Copied"
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {backupCodes.map((code) => (
                        <div
                          key={code}
                          className="rounded-xs border border-border bg-surface-subtle px-2 py-1.5 text-center font-mono text-xs text-ink"
                        >
                          {code}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "audit" && (
            <div className="space-y-2">
              {auditEvents.length > 0 && (
                <div className="flex justify-end pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      const json = JSON.stringify(auditEvents, null, 2);
                      const blob = new Blob([json], {
                        type: "application/json;charset=utf-8",
                      });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = "onepasswordserver-audit-log.json";
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
                  >
                    <IconDownload size={14} stroke={1.5} />
                    <span>Download Audit JSON</span>
                  </button>
                </div>
              )}
              {auditEvents.length === 0 ? (
                <div className="rounded-md border border-border bg-surface-subtle p-4 text-sm text-ink-muted">
                  No audit events recorded yet.
                </div>
              ) : (
                auditEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-medium text-ink">
                        {ev.action} <span className="text-ink-muted">/ {ev.target}</span>
                      </div>
                      <div className="mt-0.5 text-ink-muted">{ev.detail}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-xs px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase ${
                          ev.status === "ok"
                            ? "bg-success-soft text-success"
                            : "bg-danger-soft text-danger"
                        }`}
                      >
                        {ev.status}
                      </span>
                      <span className="font-mono text-ink-muted">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
