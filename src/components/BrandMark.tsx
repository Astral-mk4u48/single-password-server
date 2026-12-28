export function BrandMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="32" height="32" rx="7" fill="var(--color-accent)" />
      <rect
        x="7.5"
        y="13.5"
        width="17"
        height="11"
        rx="2"
        stroke="#FFFFFF"
        strokeWidth="2"
      />
      <path
        d="M11.5 13.5V10.75C11.5 8.12665 13.5147 6 16 6C18.4853 6 20.5 8.12665 20.5 10.75V13.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="16" cy="19" r="1.75" fill="#FFFFFF" />
    </svg>
  );
}
