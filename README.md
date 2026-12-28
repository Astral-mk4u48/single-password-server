# OnePasswordServer

A browser-based single-password credential vault, RFC 6238 TOTP authenticator, and reverse-proxy SSO config generator for self-hosted applications.

## Architecture & Features

Running self-hosted services (mail servers, Git forges, cloud storage, telemetry dashboards) behind a single identity usually forces an uncomfortable choice between password reuse and fragmented local logins. I built OnePasswordServer so every self-hosted app keeps a unique, high-entropy credential and TOTP secret inside one locally encrypted AES-256-GCM vault, while exporting ready-to-use reverse-proxy SSO configs for Authelia and Caddy.

```mermaid
flowchart LR
  Browser["Browser Vault Workspace"]
  WebCrypto["Web Crypto API (AES-256-GCM + PBKDF2-SHA256)"]
  LocalStorage["Encrypted Envelope Storage"]
  HashAPI["POST /api/crypto/hash"]
  VerifyAPI["POST /api/auth/verify"]
  MfaAPI["POST /api/mfa/verify"]
  ExportAPI["POST /api/export"]
  HealthAPI["GET /api/healthz"]
  Scrypt["Node scrypt + timingSafeEqual"]
  TotpEngine["RFC 6238 HMAC-SHA1 TOTP"]

  Browser --> WebCrypto
  WebCrypto --> LocalStorage
  Browser --> HashAPI --> Scrypt
  Browser --> VerifyAPI --> Scrypt
  VerifyAPI --> TotpEngine
  Browser --> MfaAPI --> TotpEngine
  Browser --> ExportAPI
  Browser --> HealthAPI
```

Key capabilities:

- **Envelope AES-256-GCM Vault with Recovery Key Wrap**: Every vault save generates a random 256-bit Data Encryption Key (DEK) wrapped twice via PBKDF2-SHA256 (150,000 iterations), once by the Master Password and once by an Emergency Recovery Key (`OPS-XXXX-XXXX-XXXX-XXXX-XXXX`). If I forget the Master Password, the Recovery Key unwraps the DEK on the lock screen and lets me rotate the password without losing stored credentials.
- **Server-Side Login Verification**: Saving an account computes a salted `$scrypt$` verification hash and SHA-256 reuse fingerprint via `/api/crypto/hash`. The Verify Login flow checks submitted credentials and live 6-digit TOTP codes using constant-time `crypto.timingSafeEqual` inside `/api/auth/verify`.
- **Password Reuse Audit & CSPRNG Generator**: Detects duplicate password fingerprints across stored apps in real time and generates unbiased random passwords or passphrases with live entropy bit estimates.
- **RFC 6238 TOTP Multi-Factor Authentication**: Generates Base32 secrets, `otpauth://` URIs, synchronized 30-second countdown codes, and optional Vault Master 2FA with one-time backup codes.
- **One-Click Starter Presets & SSO Export**: Includes realistic starter presets for Email (`Stalwart Mail + Roundcube`), Git (`Forgejo Self-Hosted`), and Cloud Storage (`Nextcloud Homelab`). Exports encrypted `.ops-vault.json` backups (with round-trip import), Authelia `users_database.yml`, Caddy `forward_auth` blocks, JSON, and CSV.
- **Keyboard-First Ergonomics**: Press `Ctrl + Shift + P` for the command palette, `N` to add an account, `V` to verify login, `E` to export, `/` to search, `L` to lock the vault, and `?` to view all shortcuts.

## Trade-offs & Known Limitations

- **Client-Side Envelope Persistence vs. Multi-Device Sync**: I kept the encrypted vault envelope in browser storage with downloadable `.ops-vault.json` backups so no plaintext credentials ever touch a shared database. Past single-operator homelab usage, I would back the encrypted blob with a synced Postgres or S3-compatible object store guarded by WebAuthn passkeys.
- **In-Memory Sliding-Window Rate Limiter**: API routes enforce per-IP rate limits in memory for zero-dependency deployment on serverless Node runtimes. Under multi-region traffic spikes, I would swap the in-memory map for Upstash Redis atomic counters.
- **Scrypt vs. Argon2id**: I chose Node's built-in `crypto.scrypt` (`N=16384, r=8, p=1`) to avoid native binary compilation friction across serverless platforms. For dedicated self-hosted Docker deployments targeting Authelia's default Argon2id backend, adding a native Argon2id worker is a straightforward v2 upgrade.

## Local Setup

```bash
git clone https://github.com/Astral-mk4u48/single-password-server.git
cd single-password-server
cp .env.example .env.local
npm install
npm run dev
```

Run checks locally:

```bash
npm run audit:slop
npm run lint
npm run typecheck
npm test
npm run build
```

## Deployment

- Live Production App: https://single-password-server.vercel.app
- Health Check Endpoint: https://single-password-server.vercel.app/api/healthz

## License

MIT
