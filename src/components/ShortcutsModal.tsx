"use client";

import { IconX } from "@tabler/icons-react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; action: string }> = [
  { keys: ["Ctrl", "Shift", "P"], action: "Open Command Palette" },
  { keys: ["N"], action: "Add New Account" },
  { keys: ["V"], action: "Verify Application Login" },
  { keys: ["E"], action: "Export Vault & SSO Configs" },
  { keys: ["R"], action: "Open Recovery Key & Master MFA" },
  { keys: ["L"], action: "Lock Vault" },
  { keys: ["/"], action: "Focus Account Search" },
  { keys: ["?"], action: "Toggle Keyboard Shortcuts" },
  { keys: ["Esc"], action: "Close Active Dialog" },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-overlay-in w-full max-w-md overflow-hidden rounded-lg border border-border bg-surface shadow-modal">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 id="shortcuts-title" className="text-base font-semibold text-ink">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <IconX size={18} stroke={1.5} />
          </button>
        </div>

        <div className="divide-y divide-border px-5 py-2">
          {SHORTCUTS.map((item) => (
            <div
              key={item.action}
              className="flex items-center justify-between gap-4 py-2.5 text-sm"
            >
              <span className="text-ink">{item.action}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((key) => (
                  <kbd
                    key={key}
                    className="rounded-xs border border-border bg-surface-subtle px-2 py-0.5 font-mono text-xs font-medium text-ink"
                  >
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
