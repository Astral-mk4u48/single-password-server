"use client";

import { useEffect, useMemo, useState } from "react";
import {
  IconAlertTriangle,
  IconEye,
  IconEyeOff,
  IconKey,
  IconRefresh,
  IconShieldCheck,
  IconX,
} from "@tabler/icons-react";
import {
  evaluatePasswordStrength,
  generateSecurePassword,
  sha256Hex,
} from "@/lib/crypto";
import { STARTER_PRESETS, type StarterPresetTemplate } from "@/lib/presets";
import { buildOtpAuthUri, generateTotpSecret } from "@/lib/totp";
import {
  CATEGORY_LABELS,
  type AccountCategory,
  type VaultAccount,
} from "@/lib/types";
import { accountInputSchema } from "@/lib/validation";
import { TotpBadge } from "./TotpBadge";

interface AddAccountModalProps {
  open: boolean;
  editingAccount: VaultAccount | null;
  existingAccounts: VaultAccount[];
  initialPreset?: StarterPresetTemplate | null;
  onClose: () => void;
  onSave: (account: VaultAccount, isEdit: boolean) => Promise<void>;
}

const CATEGORIES: AccountCategory[] = [
  "email",
  "git",
  "cloud-storage",
  "monitoring",
  "infrastructure",
  "other",
];

export function AddAccountModal({
  open,
  editingAccount,
  existingAccounts,
  initialPreset,
  onClose,
  onSave,
}: AddAccountModalProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AccountCategory>("email");
  const [url, setUrl] = useState("https://");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [genMode, setGenMode] = useState<"random" | "passphrase">("random");
  const [genLength, setGenLength] = useState(22);
  const [enableTotp, setEnableTotp] = useState(false);
  const [totpSecret, setTotpSecret] = useState("");
  const [ssoGroup, setSsoGroup] = useState("homelab-users");
  const [notes, setNotes] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [shakeForm, setShakeForm] = useState(false);
  const [passwordFingerprint, setPasswordFingerprint] = useState("");

  useEffect(() => {
    if (!open) return;

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(false);

    if (editingAccount) {
      setName(editingAccount.name);
      setCategory(editingAccount.category);
      setUrl(editingAccount.url);
      setUsername(editingAccount.username);
      setPassword(editingAccount.password);
      setEnableTotp(Boolean(editingAccount.totpSecret));
      setTotpSecret(editingAccount.totpSecret ?? "");
      setSsoGroup(editingAccount.ssoGroup);
      setNotes(editingAccount.notes);
      setShowPassword(false);
      return;
    }

    if (initialPreset) {
      applyPreset(initialPreset);
      return;
    }

    setName("");
    setCategory("email");
    setUrl("https://");
    setUsername("");
    setPassword(generateSecurePassword({ mode: "random", length: 22 }));
    setEnableTotp(true);
    setTotpSecret(generateTotpSecret());
    setSsoGroup("homelab-users");
    setNotes("");
    setShowPassword(false);
  }, [open, editingAccount, initialPreset]);

  useEffect(() => {
    let active = true;
    if (!password) {
      setPasswordFingerprint("");
      return;
    }
    sha256Hex(password).then((fp) => {
      if (active) setPasswordFingerprint(fp);
    });
    return () => {
      active = false;
    };
  }, [password]);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const reusedWith = useMemo(() => {
    if (!passwordFingerprint) return [];
    return existingAccounts.filter(
      (acc) =>
        acc.id !== editingAccount?.id &&
        acc.passwordFingerprint === passwordFingerprint
    );
  }, [existingAccounts, editingAccount, passwordFingerprint]);

  if (!open) return null;

  function applyPreset(preset: StarterPresetTemplate) {
    setName(preset.name);
    setCategory(preset.category);
    setUrl(preset.url);
    setUsername(preset.username);
    setPassword(generateSecurePassword({ mode: "random", length: 22 }));
    setEnableTotp(true);
    setTotpSecret(generateTotpSecret());
    setSsoGroup(preset.ssoGroup);
    setNotes(preset.notes);
    setFieldErrors({});
    setSubmitError(null);
  }

  function handleRegeneratePassword() {
    setPassword(
      generateSecurePassword({
        mode: genMode,
        length: genLength,
        wordCount: 5,
      })
    );
    setShowPassword(true);
  }

  function handleToggleTotp(checked: boolean) {
    setEnableTotp(checked);
    if (checked && !totpSecret) {
      setTotpSecret(generateTotpSecret());
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = accountInputSchema.safeParse({
      name,
      category,
      url,
      username,
      password,
      totpSecret: enableTotp ? totpSecret : null,
      ssoGroup,
      notes,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const nextErrors: Record<string, string> = {};
      for (const [k, msgs] of Object.entries(flat)) {
        if (msgs && msgs[0]) nextErrors[k] = msgs[0];
      }
      setFieldErrors(nextErrors);
      setShakeForm(true);
      setTimeout(() => setShakeForm(false), 220);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/crypto/hash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: parsed.data.password }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Could not hash credential on server");
      }

      const now = new Date().toISOString();
      const account: VaultAccount = {
        id: editingAccount?.id ?? crypto.randomUUID(),
        name: parsed.data.name,
        category: parsed.data.category,
        url: parsed.data.url,
        username: parsed.data.username,
        password: parsed.data.password,
        totpSecret: parsed.data.totpSecret,
        ssoGroup: parsed.data.ssoGroup,
        notes: parsed.data.notes,
        passwordHash: payload.hash,
        passwordFingerprint: payload.fingerprint,
        lastVerifiedAt: editingAccount?.lastVerifiedAt ?? null,
        createdAt: editingAccount?.createdAt ?? now,
        updatedAt: now,
      };

      await onSave(account, Boolean(editingAccount));
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to save account credential. Check your connection and retry."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const strengthColor =
    strength.score >= 4
      ? "bg-success"
      : strength.score === 3
        ? "bg-accent"
        : strength.score === 2
          ? "bg-warning"
          : "bg-danger";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-account-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`animate-overlay-in flex max-h-[90svh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-modal ${
          shakeForm ? "animate-shake" : ""
        }`}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2
              id="add-account-title"
              className="text-base font-semibold text-ink"
            >
              {editingAccount ? "Edit Account Credential" : "Add New Account"}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Encrypted with AES-256-GCM and hashed via scrypt for login checks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
          >
            <IconX size={18} stroke={1.5} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-6 py-4"
          noValidate
        >
          {!editingAccount && (
            <div className="rounded-md border border-border bg-surface-subtle p-3">
              <div className="text-xs font-medium text-ink-secondary">
                Starter presets (fill in one click)
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {STARTER_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="inline-flex min-h-10 items-center rounded-sm border border-border bg-surface px-3 text-xs font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:border-accent hover:text-accent"
                  >
                    Use {preset.shortLabel} Preset
                  </button>
                ))}
              </div>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger"
            >
              <IconAlertTriangle size={18} stroke={1.5} className="mt-0.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="acc-name"
                className="block text-xs font-medium text-ink-secondary"
              >
                Application Name
              </label>
              <input
                id="acc-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Forgejo Self-Hosted"
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                required
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-danger">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="acc-category"
                className="block text-xs font-medium text-ink-secondary"
              >
                Category
              </label>
              <select
                id="acc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AccountCategory)}
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="acc-url"
                className="block text-xs font-medium text-ink-secondary"
              >
                Application URL
              </label>
              <input
                id="acc-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://git.homelab.internal"
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                required
              />
              {fieldErrors.url && (
                <p className="mt-1 text-xs text-danger">{fieldErrors.url}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="acc-sso-group"
                className="block text-xs font-medium text-ink-secondary"
              >
                SSO Access Group
              </label>
              <input
                id="acc-sso-group"
                type="text"
                value={ssoGroup}
                onChange={(e) => setSsoGroup(e.target.value)}
                placeholder="mail-users"
                className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                required
              />
              {fieldErrors.ssoGroup && (
                <p className="mt-1 text-xs text-danger">{fieldErrors.ssoGroup}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="acc-username"
              className="block text-xs font-medium text-ink-secondary"
            >
              Username or Email
            </label>
            <input
              id="acc-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="pavan@homelab.internal"
              className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              required
            />
            {fieldErrors.username && (
              <p className="mt-1 text-xs text-danger">{fieldErrors.username}</p>
            )}
          </div>

          <div className="rounded-md border border-border bg-surface-subtle p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="acc-password"
                className="text-xs font-medium text-ink-secondary"
              >
                Application Password
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = genMode === "random" ? "passphrase" : "random";
                    setGenMode(next);
                    setPassword(
                      generateSecurePassword({
                        mode: next,
                        length: genLength,
                        wordCount: 5,
                      })
                    );
                    setShowPassword(true);
                  }}
                  className="inline-flex min-h-8 items-center rounded-xs border border-border bg-surface px-2 text-xs font-medium text-ink-secondary whitespace-nowrap hover:text-ink"
                >
                  Mode: {genMode === "random" ? "Random" : "Passphrase"}
                </button>
                <button
                  type="button"
                  onClick={handleRegeneratePassword}
                  className="inline-flex min-h-8 items-center gap-1 rounded-xs border border-border bg-surface px-2.5 text-xs font-medium text-accent whitespace-nowrap hover:bg-accent-soft"
                >
                  <IconRefresh size={14} stroke={1.5} />
                  <span>Generate</span>
                </button>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <input
                id="acc-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 flex-1 rounded-sm border border-border bg-surface px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Reveal password"}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
              >
                {showPassword ? (
                  <IconEyeOff size={16} stroke={1.5} />
                ) : (
                  <IconEye size={16} stroke={1.5} />
                )}
              </button>
            </div>

            {genMode === "random" && (
              <div className="mt-2 flex items-center gap-3">
                <span className="text-xs text-ink-muted whitespace-nowrap">
                  Length: <strong className="font-mono text-ink">{genLength}</strong>
                </span>
                <input
                  type="range"
                  min={12}
                  max={40}
                  value={genLength}
                  aria-label="Generated password length"
                  onChange={(e) => {
                    const nextLen = Number(e.target.value);
                    setGenLength(nextLen);
                    setPassword(
                      generateSecurePassword({ mode: "random", length: nextLen })
                    );
                  }}
                  className="h-1.5 flex-1 accent-accent"
                />
              </div>
            )}

            <div className="mt-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">
                  Strength: {strength.tier} ({strength.entropyBits} bits)
                </span>
                <span className="font-mono text-ink-muted">
                  Est. crack: {strength.crackTimeLabel}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((seg) => (
                  <div
                    key={seg}
                    className={`h-1.5 rounded-full transition-colors duration-150 ${
                      seg <= strength.score ? strengthColor : "bg-border"
                    }`}
                  />
                ))}
              </div>
            </div>

            {reusedWith.length > 0 && (
              <div
                role="alert"
                className="mt-2.5 flex items-start gap-2 rounded-sm border border-warning bg-warning-soft px-2.5 py-2 text-xs text-warning"
              >
                <IconAlertTriangle size={15} stroke={1.5} className="mt-0.5 shrink-0" />
                <span>
                  Password reuse detected: matches{" "}
                  <strong>{reusedWith.map((a) => a.name).join(", ")}</strong>. Generate
                  a unique credential to isolate breach impact.
                </span>
              </div>
            )}

            {fieldErrors.password && (
              <p className="mt-1.5 text-xs text-danger">{fieldErrors.password}</p>
            )}
          </div>

          <div className="rounded-md border border-border bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={enableTotp}
                  onChange={(e) => handleToggleTotp(e.target.checked)}
                  className="h-4 w-4 rounded-xs border-border accent-accent"
                />
                <IconShieldCheck size={16} stroke={1.5} className="text-accent" />
                <span>Enable TOTP Multi-Factor Authentication (2FA)</span>
              </label>

              {enableTotp && (
                <button
                  type="button"
                  onClick={() => setTotpSecret(generateTotpSecret())}
                  className="inline-flex min-h-8 items-center gap-1 rounded-xs border border-border px-2.5 text-xs font-medium text-ink-secondary whitespace-nowrap hover:bg-surface-subtle hover:text-ink"
                >
                  <IconKey size={14} stroke={1.5} />
                  <span>New Secret</span>
                </button>
              )}
            </div>

            {enableTotp && (
              <div className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="acc-totp"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Base32 Secret Key
                  </label>
                  <input
                    id="acc-totp"
                    type="text"
                    value={totpSecret}
                    onChange={(e) => setTotpSecret(e.target.value.toUpperCase())}
                    placeholder="JBSWY3DPEHPK3PXP..."
                    className="mt-1 h-10 w-full rounded-sm border border-border bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  />
                  {fieldErrors.totpSecret && (
                    <p className="mt-1 text-xs text-danger">
                      {fieldErrors.totpSecret}
                    </p>
                  )}
                </div>

                {totpSecret.length >= 16 && /^[A-Z2-7]+=*$/i.test(totpSecret.replace(/[\s-]/g, "")) && (
                  <>
                    <TotpBadge secret={totpSecret} size="lg" />
                    <div className="truncate font-mono text-[11px] text-ink-muted">
                      {buildOtpAuthUri({
                        issuer: name || "OnePasswordServer",
                        accountName: username || "operator",
                        secret: totpSecret,
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="acc-notes"
              className="block text-xs font-medium text-ink-secondary"
            >
              Operational Notes (optional)
            </label>
            <textarea
              id="acc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reverse proxy port, OIDC redirect URI, or recovery hints"
              className="mt-1.5 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-10 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 items-center rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
            >
              {submitting
                ? "Encrypting..."
                : editingAccount
                  ? "Save Changes"
                  : "Save Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
