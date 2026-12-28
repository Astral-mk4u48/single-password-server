"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconCommand,
  IconDownload,
  IconEdit,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconKey,
  IconKeyboard,
  IconLock,
  IconLogin2,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconShieldLock,
  IconTrash,
} from "@tabler/icons-react";
import {
  decryptVaultWithPassword,
  encryptVaultEnvelope,
  evaluatePasswordStrength,
  generateRecoveryKey,
  generateSecurePassword,
  sha256Hex,
} from "@/lib/crypto";
import {
  DEFAULT_LOCAL_MASTER_PASSWORD,
  DEFAULT_OWNER_EMAIL,
  STARTER_PRESETS,
  type StarterPresetTemplate,
} from "@/lib/presets";
import { buildOtpAuthUri } from "@/lib/totp";
import {
  CATEGORY_LABELS,
  type AccountCategory,
  type AuditEvent,
  type EncryptedVaultEnvelope,
  type ExportFormat,
  type VaultAccount,
  type VaultPayload,
} from "@/lib/types";
import { AddAccountModal } from "./AddAccountModal";
import { BrandMark } from "./BrandMark";
import { CommandPalette } from "./CommandPalette";
import { CopyButton } from "./CopyButton";
import { ExportModal } from "./ExportModal";
import { SecurityRecoveryModal } from "./SecurityRecoveryModal";
import { ShortcutsModal } from "./ShortcutsModal";
import { TotpBadge } from "./TotpBadge";
import { VaultLockScreen } from "./VaultLockScreen";
import { VerifyLoginModal } from "./VerifyLoginModal";

const STORAGE_ENVELOPE_KEY = "ops_encrypted_vault_v1";
const STORAGE_RECOVERY_KEY = "ops_recovery_key_v1";
const STORAGE_AUDIT_KEY = "ops_audit_log_v1";

type FilterMode = AccountCategory | "all" | "reused" | "weak" | "mfa";

function hostFromUrl(raw: string): string {
  try {
    return new URL(raw).host;
  } catch {
    return raw;
  }
}

export function VaultWorkspace() {
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  const [masterPassword, setMasterPassword] = useState(
    DEFAULT_LOCAL_MASTER_PASSWORD
  );
  const [recoveryKey, setRecoveryKey] = useState("");
  const [ownerEmail, setOwnerEmail] = useState(DEFAULT_OWNER_EMAIL);
  const [masterMfaEnabled, setMasterMfaEnabled] = useState(false);
  const [masterMfaSecret, setMasterMfaSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<VaultAccount[]>([]);
  const [envelope, setEnvelope] = useState<EncryptedVaultEnvelope | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null
  );

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<VaultAccount | null>(null);
  const [pendingPreset, setPendingPreset] = useState<StarterPresetTemplate | null>(
    null
  );
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    setToast({ kind, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const appendAudit = useCallback(
    (
      action: AuditEvent["action"],
      target: string,
      status: "ok" | "error",
      detail: string
    ) => {
      const event: AuditEvent = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        action,
        target,
        status,
        detail,
      };
      setAuditEvents((prev) => {
        const next = [event, ...prev].slice(0, 40);
        try {
          localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    []
  );

  const persistVault = useCallback(
    async (
      nextAccounts: VaultAccount[],
      opts?: {
        nextMasterPassword?: string;
        nextRecoveryKey?: string;
        nextOwnerEmail?: string;
        nextMasterMfaEnabled?: boolean;
        nextMasterMfaSecret?: string | null;
        nextBackupCodes?: string[];
      }
    ) => {
      const pw = opts?.nextMasterPassword ?? masterPassword;
      const rk = opts?.nextRecoveryKey ?? recoveryKey;
      const payload: VaultPayload = {
        ownerEmail: opts?.nextOwnerEmail ?? ownerEmail,
        masterMfaEnabled: opts?.nextMasterMfaEnabled ?? masterMfaEnabled,
        masterMfaSecret:
          opts?.nextMasterMfaSecret !== undefined
            ? opts.nextMasterMfaSecret
            : masterMfaSecret,
        backupCodes: opts?.nextBackupCodes ?? backupCodes,
        accounts: nextAccounts,
      };

      const nextEnvelope = await encryptVaultEnvelope({
        plaintextJson: JSON.stringify(payload),
        masterPassword: pw,
        recoveryKey: rk,
        accountCount: nextAccounts.length,
      });

      setEnvelope(nextEnvelope);
      try {
        localStorage.setItem(STORAGE_ENVELOPE_KEY, JSON.stringify(nextEnvelope));
        localStorage.setItem(STORAGE_RECOVERY_KEY, rk);
      } catch {
        // Storage disabled in private contexts
      }
      return nextEnvelope;
    },
    [
      masterPassword,
      recoveryKey,
      ownerEmail,
      masterMfaEnabled,
      masterMfaSecret,
      backupCodes,
    ]
  );

  const buildStarterAccounts = useCallback(async (): Promise<VaultAccount[]> => {
    const now = new Date().toISOString();
    const results = await Promise.all(
      STARTER_PRESETS.map(async (preset) => {
        let passwordHash = "";
        let passwordFingerprint = "";
        try {
          const res = await fetch("/api/crypto/hash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password: preset.defaultPassword }),
          });
          if (res.ok) {
            const data = await res.json();
            passwordHash = data.hash;
            passwordFingerprint = data.fingerprint;
          }
        } catch {
          // Fallback fingerprint computed locally if API unreachable during init
        }

        if (!passwordFingerprint) {
          passwordFingerprint = await sha256Hex(preset.defaultPassword);
        }
        if (!passwordHash) {
          passwordHash = `$scrypt$ln=14,r=8,p=1$offline$${passwordFingerprint.slice(0, 32)}`;
        }

        return {
          id: crypto.randomUUID(),
          name: preset.name,
          category: preset.category,
          url: preset.url,
          username: preset.username,
          password: preset.defaultPassword,
          totpSecret: preset.defaultTotpSecret,
          ssoGroup: preset.ssoGroup,
          notes: preset.notes,
          passwordHash,
          passwordFingerprint,
          lastVerifiedAt: null,
          createdAt: now,
          updatedAt: now,
        } satisfies VaultAccount;
      })
    );
    return results;
  }, []);

  const initializeVault = useCallback(async () => {
    setLoading(true);
    setInitError(null);

    try {
      const savedAudit = localStorage.getItem(STORAGE_AUDIT_KEY);
      if (savedAudit) {
        try {
          setAuditEvents(JSON.parse(savedAudit));
        } catch {
          // Ignore malformed audit cache
        }
      }

      const savedEnvelopeRaw = localStorage.getItem(STORAGE_ENVELOPE_KEY);
      const savedRecovery = localStorage.getItem(STORAGE_RECOVERY_KEY);

      if (savedEnvelopeRaw) {
        const parsedEnv = JSON.parse(savedEnvelopeRaw) as EncryptedVaultEnvelope;
        if (parsedEnv.format === "onepasswordserver-vault" && parsedEnv.ciphertext) {
          try {
            const decrypted = await decryptVaultWithPassword(
              parsedEnv,
              DEFAULT_LOCAL_MASTER_PASSWORD
            );
            const payload = JSON.parse(decrypted) as VaultPayload;
            setEnvelope(parsedEnv);
            setRecoveryKey(savedRecovery || generateRecoveryKey());
            setOwnerEmail(payload.ownerEmail || DEFAULT_OWNER_EMAIL);
            setMasterMfaEnabled(Boolean(payload.masterMfaEnabled));
            setMasterMfaSecret(payload.masterMfaSecret ?? null);
            setBackupCodes(payload.backupCodes ?? []);
            setAccounts(payload.accounts);
            setSelectedId(payload.accounts[0]?.id ?? null);
            setLoading(false);
            return;
          } catch {
            // Vault was re-keyed with a custom master password by the operator
            setEnvelope(parsedEnv);
            setRecoveryKey(savedRecovery || "");
            setLocked(true);
            setLoading(false);
            return;
          }
        }
      }

      const freshRecoveryKey = generateRecoveryKey();
      const starterAccounts = await buildStarterAccounts();
      const payload: VaultPayload = {
        ownerEmail: DEFAULT_OWNER_EMAIL,
        masterMfaEnabled: false,
        masterMfaSecret: null,
        backupCodes: [],
        accounts: starterAccounts,
      };

      const freshEnvelope = await encryptVaultEnvelope({
        plaintextJson: JSON.stringify(payload),
        masterPassword: DEFAULT_LOCAL_MASTER_PASSWORD,
        recoveryKey: freshRecoveryKey,
        accountCount: starterAccounts.length,
      });

      localStorage.setItem(STORAGE_ENVELOPE_KEY, JSON.stringify(freshEnvelope));
      localStorage.setItem(STORAGE_RECOVERY_KEY, freshRecoveryKey);

      setRecoveryKey(freshRecoveryKey);
      setOwnerEmail(DEFAULT_OWNER_EMAIL);
      setAccounts(starterAccounts);
      setSelectedId(starterAccounts[0]?.id ?? null);
      setEnvelope(freshEnvelope);
      appendAudit(
        "preset.loaded",
        "Starter Homelab Vault",
        "ok",
        "Initialized encrypted vault with Email, Git, and Cloud Storage presets"
      );
    } catch (err) {
      setInitError(
        err instanceof Error
          ? err.message
          : "Failed to initialize encrypted vault."
      );
    } finally {
      setLoading(false);
    }
  }, [buildStarterAccounts, appendAudit]);

  useEffect(() => {
    initializeVault();
  }, [initializeVault]);

  // Global keyboard shortcuts including Ctrl + Shift + P
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (!locked) {
          setPaletteOpen((prev) => !prev);
        }
        return;
      }

      if (e.key === "Escape") {
        setPaletteOpen(false);
        setAddModalOpen(false);
        setVerifyModalOpen(false);
        setExportModalOpen(false);
        setSecurityModalOpen(false);
        setShortcutsOpen(false);
        setConfirmDeleteId(null);
        return;
      }

      if (locked) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isEditable || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        setEditingAccount(null);
        setPendingPreset(null);
        setAddModalOpen(true);
      } else if (e.key.toLowerCase() === "v") {
        e.preventDefault();
        setVerifyModalOpen(true);
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setExportModalOpen(true);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        setSecurityModalOpen(true);
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setLocked(true);
        appendAudit("vault.locked", "Master Vault", "ok", "Locked vault via keyboard");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [locked, appendAudit]);

  const fingerprintCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of accounts) {
      map.set(acc.passwordFingerprint, (map.get(acc.passwordFingerprint) ?? 0) + 1);
    }
    return map;
  }, [accounts]);

  const reusedAccountIds = useMemo(() => {
    const ids = new Set<string>();
    for (const acc of accounts) {
      if ((fingerprintCounts.get(acc.passwordFingerprint) ?? 0) > 1) {
        ids.add(acc.id);
      }
    }
    return ids;
  }, [accounts, fingerprintCounts]);

  const weakAccountIds = useMemo(() => {
    const ids = new Set<string>();
    for (const acc of accounts) {
      if (evaluatePasswordStrength(acc.password).score <= 2) {
        ids.add(acc.id);
      }
    }
    return ids;
  }, [accounts]);

  const mfaCount = useMemo(
    () => accounts.filter((a) => Boolean(a.totpSecret)).length,
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (filterMode === "reused" && !reusedAccountIds.has(acc.id)) return false;
      if (filterMode === "weak" && !weakAccountIds.has(acc.id)) return false;
      if (filterMode === "mfa" && !acc.totpSecret) return false;
      if (
        filterMode !== "all" &&
        filterMode !== "reused" &&
        filterMode !== "weak" &&
        filterMode !== "mfa" &&
        acc.category !== filterMode
      ) {
        return false;
      }

      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        acc.url.toLowerCase().includes(q) ||
        acc.ssoGroup.toLowerCase().includes(q) ||
        CATEGORY_LABELS[acc.category].toLowerCase().includes(q)
      );
    });
  }, [accounts, filterMode, searchQuery, reusedAccountIds, weakAccountIds]);

  const selectedAccount = useMemo(() => {
    const found = filteredAccounts.find((a) => a.id === selectedId);
    return found ?? filteredAccounts[0] ?? null;
  }, [filteredAccounts, selectedId]);

  async function handleSaveAccount(account: VaultAccount, isEdit: boolean) {
    const nextAccounts = isEdit
      ? accounts.map((a) => (a.id === account.id ? account : a))
      : [account, ...accounts];

    setAccounts(nextAccounts);
    setSelectedId(account.id);
    setMobileDetailOpen(true);
    await persistVault(nextAccounts);

    appendAudit(
      isEdit ? "account.updated" : "account.added",
      account.name,
      "ok",
      isEdit
        ? `Updated ${account.username} (${account.ssoGroup})`
        : `Stored ${account.username} with scrypt hash${account.totpSecret ? " and TOTP 2FA" : ""}`
    );
    notify(isEdit ? `Updated ${account.name}` : `Saved ${account.name} to encrypted vault`);
  }

  async function handleDeleteAccount(account: VaultAccount) {
    const nextAccounts = accounts.filter((a) => a.id !== account.id);
    setAccounts(nextAccounts);
    setConfirmDeleteId(null);
    if (selectedId === account.id) {
      setSelectedId(nextAccounts[0]?.id ?? null);
      setMobileDetailOpen(false);
    }
    await persistVault(nextAccounts);
    appendAudit("account.deleted", account.name, "ok", "Removed credential from vault");
    notify(`Deleted ${account.name}`);
  }

  async function handleRotateAccountPassword(account: VaultAccount) {
    setRotatingId(account.id);
    try {
      const nextPassword = generateSecurePassword({ mode: "random", length: 24 });
      const res = await fetch("/api/crypto/hash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: nextPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not hash rotated password");
      }

      const now = new Date().toISOString();
      const updated: VaultAccount = {
        ...account,
        password: nextPassword,
        passwordHash: data.hash,
        passwordFingerprint: data.fingerprint,
        lastVerifiedAt: null,
        updatedAt: now,
      };

      const nextAccounts = accounts.map((a) => (a.id === account.id ? updated : a));
      setAccounts(nextAccounts);
      setRevealedIds((prev) => ({ ...prev, [account.id]: true }));
      await persistVault(nextAccounts);
      appendAudit(
        "account.updated",
        account.name,
        "ok",
        "Rotated credential to a fresh 24-character CSPRNG password"
      );
      notify(`Rotated password for ${account.name}`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to rotate account password",
        "error"
      );
    } finally {
      setRotatingId(null);
    }
  }

  async function handleVerifiedLogin(
    accountId: string,
    verifiedAt: string,
    passed: boolean,
    detail: string
  ) {
    const target = accounts.find((a) => a.id === accountId);
    appendAudit(
      passed ? "login.verified" : "login.failed",
      target?.name ?? "Unknown",
      passed ? "ok" : "error",
      detail
    );

    if (passed) {
      const nextAccounts = accounts.map((a) =>
        a.id === accountId ? { ...a, lastVerifiedAt: verifiedAt } : a
      );
      setAccounts(nextAccounts);
      await persistVault(nextAccounts);
      notify(`Verified login for ${target?.name ?? "account"}`);
    }
  }

  async function handleImportPayload(payload: VaultPayload) {
    setOwnerEmail(payload.ownerEmail || ownerEmail);
    setMasterMfaEnabled(Boolean(payload.masterMfaEnabled));
    setMasterMfaSecret(payload.masterMfaSecret ?? null);
    setBackupCodes(payload.backupCodes ?? []);
    setAccounts(payload.accounts);
    setSelectedId(payload.accounts[0]?.id ?? null);
    await persistVault(payload.accounts, {
      nextOwnerEmail: payload.ownerEmail || ownerEmail,
      nextMasterMfaEnabled: Boolean(payload.masterMfaEnabled),
      nextMasterMfaSecret: payload.masterMfaSecret ?? null,
      nextBackupCodes: payload.backupCodes ?? [],
    });
    appendAudit(
      "vault.opened",
      "Encrypted Backup",
      "ok",
      `Restored ${payload.accounts.length} accounts from backup file`
    );
    notify(`Restored ${payload.accounts.length} account(s) from encrypted backup`);
  }

  if (locked && envelope) {
    return (
      <VaultLockScreen
        envelope={envelope}
        masterMfaEnabled={masterMfaEnabled}
        onOpenVault={async (payload, nextMasterPw, wasRecovered) => {
          setMasterPassword(nextMasterPw);
          setOwnerEmail(payload.ownerEmail || DEFAULT_OWNER_EMAIL);
          setMasterMfaEnabled(Boolean(payload.masterMfaEnabled));
          setMasterMfaSecret(payload.masterMfaSecret ?? null);
          setBackupCodes(payload.backupCodes ?? []);
          setAccounts(payload.accounts);
          setSelectedId(payload.accounts[0]?.id ?? null);
          const activeRecovery = recoveryKey || generateRecoveryKey();
          setRecoveryKey(activeRecovery);
          setLocked(false);

          if (wasRecovered) {
            await persistVault(payload.accounts, {
              nextMasterPassword: nextMasterPw,
              nextRecoveryKey: activeRecovery,
            });
            appendAudit(
              "vault.recovered",
              "Master Vault",
              "ok",
              "Unwrapped AES-256-GCM data key using Recovery Key and rotated Master Password"
            );
            notify("Vault recovered and Master Password reset");
          } else {
            appendAudit("vault.opened", "Master Vault", "ok", "Decrypted vault session");
          }
        }}
      />
    );
  }

  const selectedStrength = selectedAccount
    ? evaluatePasswordStrength(selectedAccount.password)
    : null;
  const selectedIsReused = selectedAccount
    ? reusedAccountIds.has(selectedAccount.id)
    : false;
  const selectedRevealed = selectedAccount
    ? Boolean(revealedIds[selectedAccount.id])
    : false;

  return (
    <div className="flex min-h-[100svh] flex-col bg-canvas text-ink">
      {/* Top Operational Toolbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-7 w-7 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-ink sm:text-base">
                  OnePasswordServer
                </h1>
                <span className="hidden rounded-xs border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-muted sm:inline-block">
                  AES-256-GCM
                </span>
              </div>
            </div>
          </div>

          <div className="order-3 flex w-full items-center gap-2 md:order-2 md:w-auto md:flex-1 md:max-w-sm">
            <div className="relative flex-1">
              <IconSearch
                size={16}
                stroke={1.5}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search apps, hosts, users..."
                aria-label="Search stored accounts"
                className="h-10 w-full rounded-md border border-border bg-canvas pr-8 pl-9 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
              />
              <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded-xs border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
                /
              </kbd>
            </div>
          </div>

          <div className="order-2 flex flex-wrap items-center gap-2 md:order-3">
            <button
              type="button"
              onClick={() => {
                setEditingAccount(null);
                setPendingPreset(null);
                setAddModalOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-semibold text-accent-ink whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover"
            >
              <IconPlus size={16} stroke={1.5} />
              <span>Add New Account</span>
            </button>

            <button
              type="button"
              onClick={() => setVerifyModalOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:bg-surface-subtle"
            >
              <IconLogin2 size={16} stroke={1.5} />
              <span className="hidden sm:inline">Verify Login</span>
            </button>

            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:bg-surface-subtle"
            >
              <IconDownload size={16} stroke={1.5} />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Command Palette (Ctrl + Shift + P)"
              title="Command Palette (Ctrl + Shift + P)"
              className="hidden min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-2.5 font-mono text-xs font-medium text-ink-secondary whitespace-nowrap transition-colors duration-150 hover:bg-surface-hover hover:text-ink lg:inline-flex"
            >
              <IconCommand size={15} stroke={1.5} />
              <span>Ctrl+Shift+P</span>
            </button>

            <button
              type="button"
              onClick={() => setSecurityModalOpen(true)}
              aria-label="Recovery Key and Master MFA"
              title="Recovery Key & Master MFA (R)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
            >
              <IconShieldLock size={17} stroke={1.5} />
            </button>

            <button
              type="button"
              onClick={() => {
                setLocked(true);
                appendAudit("vault.locked", "Master Vault", "ok", "Locked vault");
              }}
              aria-label="Lock Vault"
              title="Lock Vault (L)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:bg-surface-subtle hover:text-ink"
            >
              <IconLock size={17} stroke={1.5} />
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard Shortcuts"
              title="Keyboard Shortcuts (?)"
              className="hidden h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-ink-secondary transition-colors duration-150 hover:bg-surface-subtle hover:text-ink sm:inline-flex"
            >
              <IconKeyboard size={17} stroke={1.5} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        {/* Left Navigation & Vault Health Sidebar */}
        <aside className="w-full shrink-0 border-b border-border bg-surface lg:w-60 lg:border-r lg:border-b-0">
          <div className="p-4">
            <div className="text-xs font-semibold text-ink-muted">Vault Scope</div>
            <nav
              aria-label="Account categories"
              className="mt-2 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
            >
              {(
                [
                  { id: "all", label: "All Accounts", count: accounts.length },
                  {
                    id: "email",
                    label: "Email",
                    count: accounts.filter((a) => a.category === "email").length,
                  },
                  {
                    id: "git",
                    label: "Git",
                    count: accounts.filter((a) => a.category === "git").length,
                  },
                  {
                    id: "cloud-storage",
                    label: "Cloud Storage",
                    count: accounts.filter((a) => a.category === "cloud-storage").length,
                  },
                  {
                    id: "monitoring",
                    label: "Monitoring",
                    count: accounts.filter((a) => a.category === "monitoring").length,
                  },
                  {
                    id: "infrastructure",
                    label: "Infrastructure",
                    count: accounts.filter((a) => a.category === "infrastructure").length,
                  },
                ] as Array<{ id: FilterMode; label: string; count: number }>
              ).map((item) => {
                const active = filterMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilterMode(item.id)}
                    className={`flex min-h-10 shrink-0 items-center justify-between gap-3 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-xs tabular-nums">{item.count}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-4 border-t border-border pt-4">
              <div className="text-xs font-semibold text-ink-muted">
                Security Audit
              </div>
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                <button
                  type="button"
                  onClick={() => setFilterMode("reused")}
                  className={`flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
                    filterMode === "reused"
                      ? "bg-warning-soft text-warning"
                      : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                  }`}
                >
                  <span>Reused Passwords</span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      reusedAccountIds.size > 0 ? "text-warning" : "text-success"
                    }`}
                  >
                    {reusedAccountIds.size}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("weak")}
                  className={`flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
                    filterMode === "weak"
                      ? "bg-danger-soft text-danger"
                      : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                  }`}
                >
                  <span>Weak Entropy</span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      weakAccountIds.size > 0 ? "text-danger" : "text-success"
                    }`}
                  >
                    {weakAccountIds.size}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("mfa")}
                  className={`flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap ${
                    filterMode === "mfa"
                      ? "bg-accent-soft text-accent"
                      : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                  }`}
                >
                  <span>TOTP 2FA Active</span>
                  <span className="font-mono text-xs tabular-nums">
                    {mfaCount}/{accounts.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 hidden border-t border-border pt-4 lg:block">
              <div className="text-xs font-semibold text-ink-muted">
                Quick Add Preset
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {STARTER_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      setEditingAccount(null);
                      setPendingPreset(preset);
                      setAddModalOpen(true);
                    }}
                    className="flex min-h-10 items-center justify-between rounded-md border border-border bg-canvas px-3 text-xs font-medium text-ink whitespace-nowrap transition-colors duration-150 hover:border-accent hover:text-accent"
                  >
                    <span>+ {preset.shortLabel}</span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {preset.ssoGroup}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 hidden border-t border-border pt-4 lg:block">
              <div className="text-xs font-semibold text-ink-muted">
                Master Protection
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Master MFA:{" "}
                <strong className="text-ink">
                  {masterMfaEnabled ? "Enabled" : "Optional"}
                </strong>
              </p>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(true)}
                className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
              >
                <IconKey size={14} stroke={1.5} />
                <span>Recovery Key & 2FA</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Master-Detail Credential Workspace */}
        <main className="flex flex-1 flex-col">
          {initError && (
            <div
              role="alert"
              className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              <div className="flex items-center gap-2">
                <IconAlertTriangle size={18} stroke={1.5} />
                <span>{initError}</span>
              </div>
              <button
                type="button"
                onClick={initializeVault}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-danger bg-surface px-3 text-xs font-semibold text-danger whitespace-nowrap hover:bg-danger-soft"
              >
                <IconRefresh size={14} stroke={1.5} />
                <span>Retry Initialization</span>
              </button>
            </div>
          )}

          {reusedAccountIds.size > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/40 bg-warning-soft px-4 py-2.5 text-xs text-warning lg:px-6"
            >
              <div className="flex items-center gap-2">
                <IconAlertTriangle size={15} stroke={1.5} className="shrink-0" />
                <span>
                  <strong>{reusedAccountIds.size} accounts share a reused password.</strong>{" "}
                  Rotate duplicate credentials so one compromised app cannot expose others.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFilterMode("reused")}
                className="font-semibold underline whitespace-nowrap"
              >
                Show reused accounts
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid flex-1 grid-cols-1 md:grid-cols-12">
              <div className="space-y-3 border-b border-border p-4 md:col-span-5 md:border-r md:border-b-0 lg:col-span-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-20 animate-pulse rounded-md border border-border bg-surface p-3"
                  >
                    <div className="h-4 w-1/2 rounded-xs bg-surface-subtle" />
                    <div className="mt-2 h-3 w-3/4 rounded-xs bg-surface-subtle" />
                  </div>
                ))}
              </div>
              <div className="space-y-4 p-6 md:col-span-7 lg:col-span-8">
                <div className="h-6 w-1/3 animate-pulse rounded-xs bg-border" />
                <div className="h-24 animate-pulse rounded-md bg-surface" />
                <div className="h-24 animate-pulse rounded-md bg-surface" />
              </div>
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <div className="max-w-md space-y-3">
                <h2 className="text-lg font-semibold text-ink">
                  {accounts.length === 0
                    ? "Your encrypted vault has no accounts yet"
                    : "No accounts match the active filter"}
                </h2>
                <p className="text-sm text-ink-muted">
                  {accounts.length === 0
                    ? "Add a self-hosted application credential or load a starter preset for Email, Git, or Cloud Storage."
                    : "Clear your search query or switch back to All Accounts."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setFilterMode("all");
                      }}
                      className="inline-flex min-h-10 items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
                    >
                      Reset Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAccount(null);
                      setPendingPreset(null);
                      setAddModalOpen(true);
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap hover:bg-accent-hover"
                  >
                    <IconPlus size={16} stroke={1.5} />
                    <span>Add New Account</span>
                  </button>
                </div>

                {accounts.length === 0 && (
                  <div className="flex flex-wrap justify-center gap-2 pt-3">
                    {STARTER_PRESETS.map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => {
                          setEditingAccount(null);
                          setPendingPreset(preset);
                          setAddModalOpen(true);
                        }}
                        className="inline-flex min-h-10 items-center rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink whitespace-nowrap hover:border-accent hover:text-accent"
                      >
                        Load {preset.shortLabel} Preset
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid flex-1 grid-cols-1 md:grid-cols-12">
              {/* Account List Column */}
              <section
                aria-label="Stored accounts"
                className={`border-b border-border bg-surface md:col-span-5 md:block md:border-r md:border-b-0 lg:col-span-4 ${
                  mobileDetailOpen ? "hidden" : "block"
                }`}
              >
                <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-xs text-ink-muted">
                  <span>
                    Showing <strong className="text-ink">{filteredAccounts.length}</strong>{" "}
                    account{filteredAccounts.length === 1 ? "" : "s"}
                  </span>
                  <span className="font-mono">{ownerEmail}</span>
                </div>

                <div className="divide-y divide-border">
                  {filteredAccounts.map((acc) => {
                    const active = selectedAccount?.id === acc.id;
                    const reused = reusedAccountIds.has(acc.id);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(acc.id);
                          setConfirmDeleteId(null);
                          setMobileDetailOpen(true);
                        }}
                        className={`block w-full px-4 py-3.5 text-left transition-colors duration-150 ${
                          active
                            ? "bg-accent-soft/70"
                            : "bg-surface hover:bg-surface-subtle"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={`truncate text-sm font-semibold ${
                                active ? "text-accent" : "text-ink"
                              }`}
                            >
                              {acc.name}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-xs text-ink-muted">
                              {acc.username}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-xs border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                            {CATEGORY_LABELS[acc.category]}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="truncate font-mono text-ink-muted">
                            {hostFromUrl(acc.url)}
                          </span>
                          {acc.totpSecret && (
                            <span className="rounded-xs bg-success-soft px-1.5 py-0.5 font-mono font-medium text-success">
                              2FA
                            </span>
                          )}
                          {acc.lastVerifiedAt && (
                            <span className="rounded-xs bg-accent-soft px-1.5 py-0.5 font-mono font-medium text-accent">
                              Verified
                            </span>
                          )}
                          {reused && (
                            <span className="rounded-xs bg-warning-soft px-1.5 py-0.5 font-mono font-medium text-warning">
                              Reused
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Selected Credential Inspector */}
              <section
                aria-label="Account details"
                className={`bg-canvas p-4 sm:p-6 md:col-span-7 md:block lg:col-span-8 ${
                  mobileDetailOpen ? "block" : "hidden md:block"
                }`}
              >
                {selectedAccount && (
                  <div className="mx-auto max-w-2xl space-y-6">
                    <button
                      type="button"
                      onClick={() => setMobileDetailOpen(false)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink whitespace-nowrap md:hidden"
                    >
                      <IconArrowLeft size={16} stroke={1.5} />
                      <span>Back to accounts</span>
                    </button>

                    {/* Account Header */}
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-bold tracking-tight text-ink">
                            {selectedAccount.name}
                          </h2>
                          <span className="rounded-xs border border-border bg-surface px-2 py-0.5 text-xs font-medium text-ink-secondary">
                            {CATEGORY_LABELS[selectedAccount.category]}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                          <a
                            href={selectedAccount.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-accent hover:underline"
                          >
                            <span>{selectedAccount.url}</span>
                            <IconExternalLink size={13} stroke={1.5} />
                          </a>
                          <span className="font-mono">
                            SSO group: {selectedAccount.ssoGroup}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVerifyModalOpen(true)}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-semibold text-accent-ink whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover"
                        >
                          <IconLogin2 size={16} stroke={1.5} />
                          <span>Verify Login</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccount(selectedAccount);
                            setPendingPreset(null);
                            setAddModalOpen(true);
                          }}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
                        >
                          <IconEdit size={16} stroke={1.5} />
                          <span>Edit</span>
                        </button>

                        {confirmDeleteId === selectedAccount.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(selectedAccount)}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-danger px-3 text-sm font-semibold text-white whitespace-nowrap"
                          >
                            <IconTrash size={16} stroke={1.5} />
                            <span>Delete Account</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(selectedAccount.id)}
                            aria-label="Delete account"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-ink-muted hover:border-danger hover:text-danger"
                          >
                            <IconTrash size={16} stroke={1.5} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Credentials Block */}
                    <div className="space-y-4 rounded-lg border border-border bg-surface p-4 sm:p-5">
                      <div>
                        <div className="text-xs font-medium text-ink-muted">
                          Username / Identity
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface-subtle px-3 py-2 font-mono text-sm text-ink">
                            {selectedAccount.username}
                          </code>
                          <CopyButton
                            value={selectedAccount.username}
                            label="Copy"
                            ariaLabel="Copy username"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-ink-muted">
                            Application Password
                          </span>
                          {selectedStrength && (
                            <span className="font-mono text-xs text-ink-muted">
                              {selectedStrength.tier} ({selectedStrength.entropyBits} bits, crack:{" "}
                              {selectedStrength.crackTimeLabel})
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-border bg-surface-subtle px-3 py-2 font-mono text-sm text-ink whitespace-nowrap">
                            {selectedRevealed
                              ? selectedAccount.password
                              : "••••••••••••••••••••"}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({
                                ...prev,
                                [selectedAccount.id]: !prev[selectedAccount.id],
                              }))
                            }
                            aria-label={
                              selectedRevealed ? "Hide password" : "Reveal password"
                            }
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                          >
                            {selectedRevealed ? (
                              <IconEyeOff size={16} stroke={1.5} />
                            ) : (
                              <IconEye size={16} stroke={1.5} />
                            )}
                          </button>
                          <CopyButton
                            value={selectedAccount.password}
                            label="Copy"
                            ariaLabel="Copy password"
                          />
                        </div>

                        {selectedIsReused && (
                          <div
                            role="alert"
                            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-xs text-warning"
                          >
                            <div className="flex items-start gap-2">
                              <IconAlertTriangle
                                size={15}
                                stroke={1.5}
                                className="mt-0.5 shrink-0"
                              />
                              <span>
                                This password matches another stored application. Rotate it to
                                isolate breach impact.
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={rotatingId === selectedAccount.id}
                              onClick={() => handleRotateAccountPassword(selectedAccount)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-xs border border-warning bg-surface px-2.5 text-xs font-semibold text-warning whitespace-nowrap hover:bg-warning-soft disabled:opacity-60"
                            >
                              <IconRefresh size={13} stroke={1.5} />
                              <span>
                                {rotatingId === selectedAccount.id
                                  ? "Rotating..."
                                  : "Rotate Password"}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                      {selectedAccount.totpSecret ? (
                        <div className="space-y-2 border-t border-border pt-4">
                          <TotpBadge secret={selectedAccount.totpSecret} size="lg" />
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="font-mono text-xs text-ink-muted">
                              Secret: {selectedAccount.totpSecret.slice(0, 6)}••••••
                            </span>
                            <CopyButton
                              value={buildOtpAuthUri({
                                issuer: selectedAccount.name,
                                accountName: selectedAccount.username,
                                secret: selectedAccount.totpSecret,
                              })}
                              label="Copy otpauth URI"
                              copiedLabel="Copied URI"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-ink-muted">
                          <span>TOTP 2FA is not configured for this account.</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAccount(selectedAccount);
                              setAddModalOpen(true);
                            }}
                            className="font-semibold text-accent hover:underline"
                          >
                            Add TOTP Secret
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Verification & Cryptographic Metadata */}
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-ink-secondary">
                          Cryptographic Verification Metadata
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-xs px-2 py-0.5 text-xs font-medium ${
                            selectedAccount.lastVerifiedAt
                              ? "bg-success-soft text-success"
                              : "bg-surface-subtle text-ink-muted"
                          }`}
                        >
                          <IconShieldCheck size={14} stroke={1.5} />
                          <span>
                            {selectedAccount.lastVerifiedAt
                              ? `Verified ${new Date(
                                  selectedAccount.lastVerifiedAt
                                ).toLocaleString()}`
                              : "Not yet verified"}
                          </span>
                        </span>
                      </div>

                      <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                        <div className="rounded-md border border-border bg-surface p-3">
                          <dt className="text-ink-muted">Scrypt Verification Hash</dt>
                          <dd className="mt-1 truncate font-mono text-ink">
                            {selectedAccount.passwordHash}
                          </dd>
                        </div>
                        <div className="rounded-md border border-border bg-surface p-3">
                          <dt className="text-ink-muted">Reuse Fingerprint (SHA-256)</dt>
                          <dd className="mt-1 truncate font-mono text-ink">
                            {selectedAccount.passwordFingerprint}
                          </dd>
                        </div>
                      </dl>

                      {selectedAccount.notes && (
                        <div className="rounded-md border border-border bg-surface p-3 text-xs">
                          <div className="font-medium text-ink-muted">Notes</div>
                          <p className="mt-1 leading-relaxed text-ink">
                            {selectedAccount.notes}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Compact Operational Footer */}
      <footer className="border-t border-border bg-surface px-4 py-2.5 text-xs text-ink-muted lg:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Vault encrypted locally with <span className="font-mono text-ink">AES-256-GCM</span>
            </span>
            <span className="hidden sm:inline">
              Initial dev passphrase:{" "}
              <code className="rounded-xs bg-surface-subtle px-1.5 py-0.5 font-mono text-ink">
                {DEFAULT_LOCAL_MASTER_PASSWORD}
              </code>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="font-mono text-ink-secondary hover:text-accent"
            >
              Ctrl+Shift+P Command Palette
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="font-mono text-ink-secondary hover:text-accent"
            >
              ? Shortcuts
            </button>
          </div>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-sm font-medium shadow-popover ${
            toast.kind === "ok"
              ? "border-success bg-surface text-success"
              : "border-danger bg-surface text-danger"
          }`}
        >
          {toast.kind === "ok" ? (
            <IconCheck size={16} stroke={1.5} />
          ) : (
            <IconAlertTriangle size={16} stroke={1.5} />
          )}
          <span className="text-ink">{toast.text}</span>
        </div>
      )}

      {/* Modals & Command Palette */}
      <AddAccountModal
        open={addModalOpen}
        editingAccount={editingAccount}
        existingAccounts={accounts}
        initialPreset={pendingPreset}
        onClose={() => {
          setAddModalOpen(false);
          setEditingAccount(null);
          setPendingPreset(null);
        }}
        onSave={handleSaveAccount}
      />

      <VerifyLoginModal
        open={verifyModalOpen}
        accounts={accounts}
        initialAccountId={selectedAccount?.id ?? null}
        masterMfaEnabled={masterMfaEnabled}
        masterMfaSecret={masterMfaSecret}
        onClose={() => setVerifyModalOpen(false)}
        onVerified={handleVerifiedLogin}
      />

      <ExportModal
        open={exportModalOpen}
        accounts={accounts}
        ownerEmail={ownerEmail}
        envelope={envelope}
        masterPassword={masterPassword}
        onClose={() => setExportModalOpen(false)}
        onExported={(fmt: ExportFormat, file: string, bytes: number) => {
          appendAudit(
            "vault.exported",
            file,
            "ok",
            `Exported ${fmt} (${bytes} bytes)`
          );
          notify(`Exported ${file}`);
        }}
        onImportPayload={handleImportPayload}
      />

      <SecurityRecoveryModal
        open={securityModalOpen}
        masterPassword={masterPassword}
        recoveryKey={recoveryKey}
        masterMfaEnabled={masterMfaEnabled}
        masterMfaSecret={masterMfaSecret}
        backupCodes={backupCodes}
        auditEvents={auditEvents}
        onClose={() => setSecurityModalOpen(false)}
        onRotateMasterPassword={async (nextPw) => {
          setMasterPassword(nextPw);
          await persistVault(accounts, { nextMasterPassword: nextPw });
          appendAudit(
            "vault.opened",
            "Master Password",
            "ok",
            "Rotated master password and re-wrapped AES-256-GCM data key"
          );
          notify("Master password rotated");
        }}
        onRegenerateRecoveryKey={async () => {
          const nextRk = generateRecoveryKey();
          setRecoveryKey(nextRk);
          await persistVault(accounts, { nextRecoveryKey: nextRk });
          appendAudit(
            "vault.opened",
            "Recovery Key",
            "ok",
            "Rotated Emergency Recovery Key and re-wrapped AES-256-GCM key"
          );
          notify("Recovery key rotated");
        }}
        onUpdateMasterMfa={async (enabled, secret, codes) => {
          setMasterMfaEnabled(enabled);
          setMasterMfaSecret(secret);
          setBackupCodes(codes);
          await persistVault(accounts, {
            nextMasterMfaEnabled: enabled,
            nextMasterMfaSecret: secret,
            nextBackupCodes: codes,
          });
          appendAudit(
            "vault.opened",
            "Master MFA",
            "ok",
            enabled ? "Enabled Vault Master 2FA" : "Disabled Vault Master 2FA"
          );
          notify(enabled ? "Vault Master MFA enabled" : "Vault Master MFA disabled");
        }}
      />

      <CommandPalette
        open={paletteOpen}
        accounts={accounts}
        onClose={() => setPaletteOpen(false)}
        onAddAccount={() => {
          setEditingAccount(null);
          setPendingPreset(null);
          setAddModalOpen(true);
        }}
        onVerifyLogin={() => setVerifyModalOpen(true)}
        onExportVault={() => setExportModalOpen(true)}
        onOpenSecurity={() => setSecurityModalOpen(true)}
        onLockVault={() => {
          setLocked(true);
          appendAudit("vault.locked", "Master Vault", "ok", "Locked via command palette");
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSelectAccount={(id) => {
          setSelectedId(id);
          setMobileDetailOpen(true);
        }}
        onUsePreset={(preset) => {
          setEditingAccount(null);
          setPendingPreset(preset);
          setAddModalOpen(true);
        }}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
