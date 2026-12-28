"use client";

import { useEffect, useState } from "react";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { generateTotpCode } from "@/lib/totp";

interface TotpBadgeProps {
  secret: string;
  size?: "sm" | "lg";
}

export function TotpBadge({ secret, size = "lg" }: TotpBadgeProps) {
  const [code, setCode] = useState<string>("------");
  const [remaining, setRemaining] = useState<number>(30);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function refresh() {
      try {
        const result = await generateTotpCode(secret, Date.now());
        if (mounted) {
          setCode(result.code);
          setRemaining(result.remainingSeconds);
        }
      } catch {
        if (mounted) {
          setCode("INVALID");
          setRemaining(0);
        }
      }
    }

    refresh();
    const interval = setInterval(refresh, 1000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [secret]);

  async function handleCopy() {
    if (!/^\d{6}$/.test(code)) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard denial in restricted frames
    }
  }

  const formattedCode =
    code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  const pct = Math.max(0, Math.min(100, (remaining / 30) * 100));
  const isExpiring = remaining <= 5;

  if (size === "sm") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xs border border-border bg-surface-subtle px-2 py-0.5 font-mono text-xs font-medium text-ink tabular-nums">
        <span>{formattedCode}</span>
        <span className={isExpiring ? "text-warning" : "text-ink-muted"}>
          {remaining}s
        </span>
      </span>
    );
  }

  return (
    <div className="rounded-md border border-border bg-surface-subtle p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-ink-muted">
            TOTP 2FA Code (RFC 6238)
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold tracking-wider text-ink tabular-nums">
            {formattedCode}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`font-mono text-xs font-medium tabular-nums ${
              isExpiring ? "text-warning" : "text-ink-muted"
            }`}
          >
            {remaining}s left
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-surface-hover ${
              copied ? "border-success text-success" : "text-ink"
            }`}
          >
            {copied ? (
              <IconCheck size={16} stroke={1.5} aria-hidden="true" />
            ) : (
              <IconCopy size={16} stroke={1.5} aria-hidden="true" />
            )}
            <span>{copied ? "Copied" : "Copy Code"}</span>
          </button>
        </div>
      </div>

      <div
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-valuenow={remaining}
        aria-valuemin={0}
        aria-valuemax={30}
        aria-label="Seconds remaining for current TOTP code"
      >
        <div
          className={`h-full transition-[width] duration-300 ease-out ${
            isExpiring ? "bg-warning" : "bg-accent"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
