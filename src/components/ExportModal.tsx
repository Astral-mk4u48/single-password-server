"use client";

import { useEffect, useRef, useState } from "react";
import {
  IconAlertCircle,
  IconCheck,
  IconDownload,
  IconFileUpload,
  IconLock,
  IconX,
} from "@tabler/icons-react";
import { decryptVaultWithPassword, sha256Hex } from "@/lib/crypto";
import type {
  EncryptedVaultEnvelope,
  ExportFormat,
  VaultAccount,
  VaultPayload,
} from "@/lib/types";
import { CopyButton } from "./CopyButton";

interface ExportModalProps {
  open: boolean;
  accounts: VaultAccount[];
  ownerEmail: string;
  envelope: EncryptedVaultEnvelope | null;
  masterPassword: string;
  onClose: () => void;
  onExported: (format: ExportFormat, filename: string, byteSize: number) => void;
  onImportPayload: (payload: VaultPayload) => Promise<void>;
}

const FORMAT_TABS: Array<{ id: ExportFormat; label: string; badge: string }> = [
  { id: "encrypted-vault", label: "Encrypted Vault", badge: "AES-256-GCM" },
  { id: "authelia-yaml", label: "Authelia YAML", badge: "SSO" },
  { id: "caddy-auth", label: "Caddyfile", badge: "Proxy" },
  { id: "json", label: "JSON", badge: "Plain" },
  { id: "csv", label: "CSV", badge: "Table" },
];

export function ExportModal({
  open,
  accounts,
  ownerEmail,
  envelope,
  masterPassword,
  onClose,
  onExported,
  onImportPayload,
}: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("encrypted-vault");
  const [content, setContent] = useState("");
  const [filename, setFilename] = useState("onepasswordserver.ops-vault.json");
  const [mimeType, setMimeType] = useState("application/json");
  const [checksum, setChecksum] = useState("");
  const [byteSize, setByteSize] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [importPassphrase, setImportPassphrase] = useState("");
  const [importStatus, setImportStatus] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDownloaded(false);
    setImportStatus(null);
    setImportPassphrase(masterPassword);
  }, [open, masterPassword]);

  useEffect(() => {
    if (!open) return;
    let active = true;

    async function buildPreview() {
      setLoading(true);
      setError(null);
      setDownloaded(false);

      try {
        if (format === "encrypted-vault") {
          if (!envelope) {
            throw new Error("Encrypted vault envelope is still initializing.");
          }
          const serialized = JSON.stringify(envelope, null, 2);
          const hash = await sha256Hex(serialized);
          if (!active) return;
          setContent(serialized);
          setFilename("onepasswordserver.ops-vault.json");
          setMimeType("application/json");
          setChecksum(hash);
          setByteSize(new Blob([serialized]).size);
          setLoading(false);
          return;
        }

        const res = await fetch("/api/export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ format, ownerEmail, accounts }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate export payload");
        }
        if (!active) return;
        setContent(data.content);
        setFilename(data.filename);
        setMimeType(data.mimeType);
        setChecksum(data.checksum);
        setByteSize(data.byteSize);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not generate export output."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    buildPreview();
    return () => {
      active = false;
    };
  }, [open, format, accounts, ownerEmail, envelope]);

  if (!open) return null;

  function handleDownload() {
    if (!content) return;
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloaded(true);
    onExported(format, filename, byteSize);
    setTimeout(() => setDownloaded(false), 2200);
  }

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus(null);

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as EncryptedVaultEnvelope;
      if (parsed.format !== "onepasswordserver-vault" || !parsed.ciphertext) {
        throw new Error("File is not a valid .ops-vault.json encrypted backup.");
      }

      const decrypted = await decryptVaultWithPassword(
        parsed,
        importPassphrase || masterPassword
      );
      const payload = JSON.parse(decrypted) as VaultPayload;
      if (!Array.isArray(payload.accounts)) {
        throw new Error("Decrypted backup does not contain an accounts array.");
      }

      await onImportPayload(payload);
      setImportStatus({
        kind: "ok",
        message: `Imported ${payload.accounts.length} account(s) from ${file.name}.`,
      });
    } catch (err) {
      setImportStatus({
        kind: "error",
        message:
          err instanceof Error
            ? err.message
            : "Decryption failed. Verify the backup password and file format.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-vault-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-overlay-in flex max-h-[90svh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2
              id="export-vault-title"
              className="text-base font-semibold text-ink"
            >
              Export Vault & SSO Configs
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Download an encrypted AES-256-GCM backup or reverse-proxy SSO configuration.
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

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Export formats">
            {FORMAT_TABS.map((tab) => {
              const active = format === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFormat(tab.id)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="rounded-xs bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>

          {format !== "encrypted-vault" && (
            <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-xs text-warning">
              <IconLock size={15} stroke={1.5} className="shrink-0" />
              <span>
                Plain or SSO config exports contain sensitive values or hashes. Store exported
                files with chmod 600 on your host.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger"
            >
              <IconAlertCircle size={18} stroke={1.5} />
              <span>{error}</span>
            </div>
          )}

          <div className="overflow-hidden rounded-md border border-border bg-surface-subtle">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 text-xs">
              <span className="font-mono font-medium text-ink">{filename}</span>
              <div className="flex items-center gap-3 font-mono text-ink-muted">
                <span>{byteSize.toLocaleString()} bytes</span>
                {checksum && (
                  <span title={`SHA-256: ${checksum}`}>
                    SHA-256 {checksum.slice(0, 12)}
                  </span>
                )}
              </div>
            </div>

            {loading ? (
              <div className="h-56 animate-pulse p-4">
                <div className="h-3 w-2/3 rounded-xs bg-border" />
                <div className="mt-2 h-3 w-5/6 rounded-xs bg-border" />
                <div className="mt-2 h-3 w-1/2 rounded-xs bg-border" />
                <div className="mt-2 h-3 w-3/4 rounded-xs bg-border" />
              </div>
            ) : (
              <pre className="max-h-64 overflow-auto p-3.5 font-mono text-xs leading-relaxed text-ink">
                {content}
              </pre>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                disabled={loading || !content}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink whitespace-nowrap transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
              >
                {downloaded ? (
                  <>
                    <IconCheck size={16} stroke={1.5} />
                    <span>Downloaded</span>
                  </>
                ) : (
                  <>
                    <IconDownload size={16} stroke={1.5} />
                    <span>Download {filename}</span>
                  </>
                )}
              </button>
              <CopyButton value={content} label="Copy Output" copiedLabel="Copied" />
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <div className="text-xs font-semibold text-ink">
              Restore from Encrypted Backup (.ops-vault.json)
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Verify round-trip integrity by importing a downloaded encrypted backup file.
            </p>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="password"
                value={importPassphrase}
                onChange={(e) => setImportPassphrase(e.target.value)}
                placeholder="Backup Master Password"
                aria-label="Backup Master Password"
                className="h-10 flex-1 rounded-md border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3.5 text-sm font-medium text-ink whitespace-nowrap hover:bg-surface-subtle"
              >
                <IconFileUpload size={16} stroke={1.5} />
                <span>Import Encrypted File</span>
              </button>
            </div>
            {importStatus && (
              <p
                role="status"
                className={`mt-2 text-xs font-medium ${
                  importStatus.kind === "ok" ? "text-success" : "text-danger"
                }`}
              >
                {importStatus.message}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
