export type AccountCategory =
  | "email"
  | "git"
  | "cloud-storage"
  | "monitoring"
  | "infrastructure"
  | "other";

export interface VaultAccount {
  id: string;
  name: string;
  category: AccountCategory;
  url: string;
  username: string;
  password: string;
  totpSecret: string | null;
  ssoGroup: string;
  notes: string;
  passwordHash: string;
  passwordFingerprint: string;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KeyWrapBlock {
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  wrappedKey: string;
}

export interface EncryptedVaultEnvelope {
  format: "onepasswordserver-vault";
  version: "1.0";
  cipher: "AES-256-GCM";
  iv: string;
  ciphertext: string;
  passwordWrap: KeyWrapBlock;
  recoveryWrap: KeyWrapBlock;
  accountCount: number;
  updatedAt: string;
}

export interface VaultPayload {
  ownerEmail: string;
  masterMfaEnabled: boolean;
  masterMfaSecret: string | null;
  backupCodes: string[];
  accounts: VaultAccount[];
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  action:
    | "account.added"
    | "account.updated"
    | "account.deleted"
    | "login.verified"
    | "login.failed"
    | "vault.exported"
    | "vault.locked"
    | "vault.opened"
    | "vault.recovered"
    | "preset.loaded";
  target: string;
  status: "ok" | "error";
  detail: string;
}

export type PasswordStrengthTier = "Weak" | "Fair" | "Strong" | "Very Strong";

export interface PasswordStrengthReport {
  entropyBits: number;
  score: number;
  tier: PasswordStrengthTier;
  crackTimeLabel: string;
  warnings: string[];
}

export type ExportFormat =
  | "encrypted-vault"
  | "authelia-yaml"
  | "caddy-auth"
  | "json"
  | "csv";

export const CATEGORY_LABELS: Record<AccountCategory, string> = {
  email: "Email",
  git: "Git",
  "cloud-storage": "Cloud Storage",
  monitoring: "Monitoring",
  infrastructure: "Infrastructure",
  other: "Other",
};
