# OnePasswordServer Design Specification

## Visual Direction: Vault Slate
A calm, high-precision operational security workspace modeled after Swiss industrial instrumentation and Linear/1Password desktop utility ergonomics. Zero marketing hero fluff: the working credential vault opens directly above the fold.

## Palette (OKLCH + Mapped Hex)
- **Page Canvas (`--color-canvas`)**: `oklch(97.8% 0.004 245)` / `#F7F8FA` (brand-tinted cool slate background)
- **Elevated Surface (`--color-surface`)**: `oklch(100% 0 0)` / `#FFFFFF` (primary vault panes, drawers, modals)
- **Subtle Surface (`--color-surface-subtle`)**: `oklch(95.4% 0.006 245)` / `#EFF1F5` (active sidebar row, code wells, input fills)
- **Primary Ink (`--color-ink`)**: `oklch(21% 0.015 255)` / `#111827` (titles, account labels, primary values)
- **Muted Ink (`--color-ink-muted`)**: `oklch(47% 0.018 250)` / `#525D70` (secondary metadata, captions, helper text)
- **Rule / Border (`--color-border`)**: `oklch(89.5% 0.008 245)` / `#DDE2EA` (1px structural hairlines)
- **Primary Accent (`--color-accent`)**: `oklch(41% 0.095 245)` / `#0F4C81` (Prussian vault blue for primary CTA, active focus rings, selected states)
- **Semantic Status Tokens** (always paired with explicit text labels):
  - Verified (`--color-success`): `oklch(47% 0.095 158)` / `#156E48`
  - Reused / Caution (`--color-warning`): `oklch(52% 0.115 70)` / `#A15C07`
  - Alert / Destructive (`--color-danger`): `oklch(46% 0.145 27)` / `#B42318`

## Typography
- **UI & Display (`--font-sans`)**: `Plus Jakarta Sans` (weights 400, 500, 600, 700). Hierarchy relies on weight and ink contrast rather than decorative size spikes.
- **Technical Metadata (`--font-mono`)**: `JetBrains Mono` (weights 400, 500, 600) strictly for passwords, TOTP 6-digit codes, service hosts, cryptographic digests, keyboard shortcuts, and exported YAML/JSON configs.

## Layout Concept
Left-aligned, full-viewport (`min-h-[100svh]`) three-region operational layout: a compact 56px top command bar with search and primary actions (`Add New Account`, `Verify Login`, `Export`, `Ctrl+Shift+P`), a slim 224px category and vault-health sidebar, and a split master-detail credential workspace that stacks cleanly at 390px with zero horizontal overflow.

## Memorable Principle
Live synchronized 30-second RFC 6238 TOTP gauge and real-time password reuse audit integrated directly into the credential inspector, paired with one-click self-hosted SSO export (Encrypted AES-256-GCM Vault, Authelia `users_database.yml`, Caddy/htpasswd).

## Spacing, Radii & Motion Discipline
- Spacing snaps strictly to `4, 8, 12, 16, 24, 32px` with at most 3 tiers per view.
- Concentric nested corner radii: outer containers `12px` (`--radius-lg`), inner panels/inputs `8px` (`--radius-md`), inline pills/keycaps `4px` (`--radius-sm`).
- Crisp 1px borders; soft tinted layered shadows reserved strictly for modals, command palette, and popovers.
- Action-connected transitions (`160ms` ease-out, closing faster at `120ms`), honoring `prefers-reduced-motion`.
- Tabler icons (`@tabler/icons-react`) strictly with uniform `stroke={1.5}` on functional actions only.
