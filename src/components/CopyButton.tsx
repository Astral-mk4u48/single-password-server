"use client";

import { useEffect, useRef, useState } from "react";
import { IconCheck, IconCopy } from "@tabler/icons-react";

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  compact = false,
  className = "",
  ariaLabel,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={ariaLabel ?? (copied ? copiedLabel : label)}
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-surface-subtle active:bg-surface-hover ${
        copied ? "border-success text-success" : "text-ink"
      } ${compact ? "min-w-10 px-2.5" : ""} ${className}`}
    >
      {copied ? (
        <IconCheck size={16} stroke={1.5} aria-hidden="true" />
      ) : (
        <IconCopy size={16} stroke={1.5} aria-hidden="true" />
      )}
      {!compact && <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
