"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconDownload,
  IconKey,
  IconKeyboard,
  IconLock,
  IconLogin2,
  IconPlus,
  IconSearch,
  IconShieldLock,
} from "@tabler/icons-react";
import { STARTER_PRESETS, type StarterPresetTemplate } from "@/lib/presets";
import type { VaultAccount } from "@/lib/types";

interface CommandPaletteProps {
  open: boolean;
  accounts: VaultAccount[];
  onClose: () => void;
  onAddAccount: () => void;
  onVerifyLogin: () => void;
  onExportVault: () => void;
  onOpenSecurity: () => void;
  onLockVault: () => void;
  onOpenShortcuts: () => void;
  onSelectAccount: (accountId: string) => void;
  onUsePreset: (preset: StarterPresetTemplate) => void;
}

interface PaletteItem {
  id: string;
  section: "Actions" | "Starter Presets" | "Stored Accounts";
  label: string;
  hint: string;
  shortcut?: string;
  onRun: () => void;
  icon: React.ReactNode;
}

export function CommandPalette({
  open,
  accounts,
  onClose,
  onAddAccount,
  onVerifyLogin,
  onExportVault,
  onOpenSecurity,
  onLockVault,
  onOpenShortcuts,
  onSelectAccount,
  onUsePreset,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: "act-add",
        section: "Actions",
        label: "Add New Account",
        hint: "Store a self-hosted app credential with TOTP",
        shortcut: "N",
        onRun: onAddAccount,
        icon: <IconPlus size={16} stroke={1.5} />,
      },
      {
        id: "act-verify",
        section: "Actions",
        label: "Verify Login",
        hint: "Test credentials and TOTP code against scrypt hash",
        shortcut: "V",
        onRun: onVerifyLogin,
        icon: <IconLogin2 size={16} stroke={1.5} />,
      },
      {
        id: "act-export",
        section: "Actions",
        label: "Export Vault & SSO Configs",
        hint: "AES-256-GCM backup, Authelia YAML, Caddyfile, JSON, CSV",
        shortcut: "E",
        onRun: onExportVault,
        icon: <IconDownload size={16} stroke={1.5} />,
      },
      {
        id: "act-security",
        section: "Actions",
        label: "Recovery Key & Master MFA",
        hint: "Manage forgotten-password recovery key and 2FA",
        shortcut: "R",
        onRun: onOpenSecurity,
        icon: <IconShieldLock size={16} stroke={1.5} />,
      },
      {
        id: "act-lock",
        section: "Actions",
        label: "Lock Vault",
        hint: "Require master password or recovery key to resume",
        shortcut: "L",
        onRun: onLockVault,
        icon: <IconLock size={16} stroke={1.5} />,
      },
      {
        id: "act-shortcuts",
        section: "Actions",
        label: "Keyboard Shortcuts",
        hint: "Inspect all workspace shortcuts",
        shortcut: "?",
        onRun: onOpenShortcuts,
        icon: <IconKeyboard size={16} stroke={1.5} />,
      },
    ];

    const presets: PaletteItem[] = STARTER_PRESETS.map((preset) => ({
      id: `preset-${preset.key}`,
      section: "Starter Presets",
      label: `Add ${preset.label}`,
      hint: preset.url,
      onRun: () => onUsePreset(preset),
      icon: <IconKey size={16} stroke={1.5} />,
    }));

    const stored: PaletteItem[] = accounts.map((acc) => ({
      id: `acc-${acc.id}`,
      section: "Stored Accounts",
      label: acc.name,
      hint: `${acc.username} (${acc.ssoGroup})`,
      onRun: () => onSelectAccount(acc.id),
      icon: <IconKey size={16} stroke={1.5} />,
    }));

    const all = [...actions, ...stored, ...presets];
    const q = query.trim().toLowerCase();
    if (!q) return all;

    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q)
    );
  }, [
    accounts,
    query,
    onAddAccount,
    onVerifyLogin,
    onExportVault,
    onOpenSecurity,
    onLockVault,
    onOpenShortcuts,
    onSelectAccount,
    onUsePreset,
  ]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (activeIndex >= items.length) {
      setActiveIndex(0);
    }
  }, [items.length, activeIndex]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        items.length ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = items[activeIndex];
      if (target) {
        onClose();
        target.onRun();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12svh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="animate-overlay-in w-full max-w-xl overflow-hidden rounded-lg border border-border bg-surface shadow-modal"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <IconSearch size={18} stroke={1.5} className="shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Run a command, jump to an account, or load a preset..."
            aria-label="Search commands and accounts"
            className="h-8 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="rounded-xs border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2" role="listbox">
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-ink-muted">
              No commands or accounts match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onClose();
                    item.onRun();
                  }}
                  className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors duration-100 ${
                    selected
                      ? "bg-accent-soft text-accent"
                      : "text-ink hover:bg-surface-subtle"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">
                        {item.label}
                      </div>
                      <div className="truncate text-xs text-ink-muted">
                        {item.section} - {item.hint}
                      </div>
                    </div>
                  </div>
                  {item.shortcut && (
                    <kbd className="shrink-0 rounded-xs border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-surface-subtle px-4 py-2 text-[11px] text-ink-muted">
          <span>Use Up/Down arrows and Enter to execute</span>
          <span className="font-mono">Ctrl + Shift + P</span>
        </div>
      </div>
    </div>
  );
}
