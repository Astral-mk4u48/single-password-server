import type {
  EncryptedVaultEnvelope,
  KeyWrapBlock,
  PasswordStrengthReport,
  PasswordStrengthTier,
} from "./types";

const PBKDF2_ITERATIONS = 150_000;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const PASSPHRASE_WORDS = [
  "anchor", "bastion", "beacon", "bridge", "cable", "cipher", "cluster", "conduit",
  "copper", "daemon", "delta", "docker", "domain", "enclave", "epoch", "fiber",
  "forge", "gateway", "granite", "harbor", "helix", "index", "kernel", "lantern",
  "lattice", "ledger", "matrix", "meridian", "mirror", "module", "nexus", "nimbus",
  "node", "orbit", "packet", "parcel", "pillar", "prism", "proxy", "quorum",
  "radar", "relay", "router", "runway", "sandbox", "sector", "sentry", "shard",
  "shield", "signal", "slate", "socket", "spark", "spindle", "stack", "stratum",
  "subnet", "switch", "syntax", "tangent", "tensor", "timber", "token", "tunnel",
  "uplink", "vault", "vector", "vertex", "vessel", "warden", "window", "zenith",
];

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  // Rejection sampling eliminates modulo bias for generated secrets
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const arr = new Uint32Array(1);
  let value = 0;
  do {
    globalThis.crypto.getRandomValues(arr);
    value = arr[0] ?? 0;
  } while (value >= limit);
  return value % maxExclusive;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateRecoveryKey(): string {
  const groups: string[] = ["OPS"];
  for (let g = 0; g < 5; g++) {
    let chunk = "";
    for (let c = 0; c < 4; c++) {
      chunk += RECOVERY_ALPHABET.charAt(randomInt(RECOVERY_ALPHABET.length));
    }
    groups.push(chunk);
  }
  return groups.join("-");
}

export function normalizeRecoveryKey(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

async function deriveKek(
  secret: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

async function wrapDataKey(
  dek: CryptoKey,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<KeyWrapBlock> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const kek = await deriveKek(passphrase, salt, iterations);
  const wrapped = await globalThis.crypto.subtle.wrapKey("raw", dek, kek, {
    name: "AES-GCM",
    iv: iv as BufferSource,
  });

  return {
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    wrappedKey: toBase64(new Uint8Array(wrapped)),
  };
}

async function unwrapDataKey(
  wrap: KeyWrapBlock,
  passphrase: string
): Promise<CryptoKey> {
  const salt = fromBase64(wrap.salt);
  const iv = fromBase64(wrap.iv);
  const wrappedBytes = fromBase64(wrap.wrappedKey);
  const kek = await deriveKek(passphrase, salt, wrap.iterations);

  return globalThis.crypto.subtle.unwrapKey(
    "raw",
    wrappedBytes as BufferSource,
    kek,
    { name: "AES-GCM", iv: iv as BufferSource },
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function encryptVaultEnvelope(params: {
  plaintextJson: string;
  masterPassword: string;
  recoveryKey: string;
  accountCount: number;
}): Promise<EncryptedVaultEnvelope> {
  const dek = await globalThis.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    dek,
    new TextEncoder().encode(params.plaintextJson)
  );

  const [passwordWrap, recoveryWrap] = await Promise.all([
    wrapDataKey(dek, params.masterPassword),
    wrapDataKey(dek, normalizeRecoveryKey(params.recoveryKey)),
  ]);

  return {
    format: "onepasswordserver-vault",
    version: "1.0",
    cipher: "AES-256-GCM",
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
    passwordWrap,
    recoveryWrap,
    accountCount: params.accountCount,
    updatedAt: new Date().toISOString(),
  };
}

async function decryptWithWrap(
  envelope: EncryptedVaultEnvelope,
  wrap: KeyWrapBlock,
  secret: string
): Promise<string> {
  const dek = await unwrapDataKey(wrap, secret);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);

  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    dek,
    ciphertext as BufferSource
  );

  return new TextDecoder().decode(decrypted);
}

export async function decryptVaultWithPassword(
  envelope: EncryptedVaultEnvelope,
  masterPassword: string
): Promise<string> {
  return decryptWithWrap(envelope, envelope.passwordWrap, masterPassword);
}

export async function decryptVaultWithRecoveryKey(
  envelope: EncryptedVaultEnvelope,
  recoveryKey: string
): Promise<string> {
  return decryptWithWrap(
    envelope,
    envelope.recoveryWrap,
    normalizeRecoveryKey(recoveryKey)
  );
}

export interface PasswordGeneratorOptions {
  mode: "random" | "passphrase";
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  wordCount: number;
}

export function generateSecurePassword(options: Partial<PasswordGeneratorOptions> = {}): string {
  const mode = options.mode ?? "random";

  if (mode === "passphrase") {
    const words = Math.max(4, Math.min(8, options.wordCount ?? 5));
    const chosen: string[] = [];
    for (let i = 0; i < words; i++) {
      const word = PASSPHRASE_WORDS[randomInt(PASSPHRASE_WORDS.length)] ?? "vault";
      chosen.push(i === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word);
    }
    const suffix = randomInt(90) + 10;
    return `${chosen.join("-")}-${suffix}`;
  }

  const length = Math.max(12, Math.min(64, options.length ?? 22));
  const excludeAmbiguous = options.excludeAmbiguous ?? true;

  const upperPool = excludeAmbiguous
    ? "ABCDEFGHJKLMNPQRSTUVWXYZ"
    : "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowerPool = excludeAmbiguous
    ? "abcdefghijkmnopqrstuvwxyz"
    : "abcdefghijklmnopqrstuvwxyz";
  const numberPool = excludeAmbiguous ? "23456789" : "0123456789";
  const symbolPool = "!@#$%^&*-_=+?";

  const pools: string[] = [];
  if (options.uppercase ?? true) pools.push(upperPool);
  if (options.lowercase ?? true) pools.push(lowerPool);
  if (options.numbers ?? true) pools.push(numberPool);
  if (options.symbols ?? true) pools.push(symbolPool);

  if (pools.length === 0) {
    pools.push(lowerPool, numberPool);
  }

  const combined = pools.join("");
  const chars: string[] = [];

  // Guarantee at least one character from each selected character class
  for (const pool of pools) {
    chars.push(pool.charAt(randomInt(pool.length)));
  }

  while (chars.length < length) {
    chars.push(combined.charAt(randomInt(combined.length)));
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i] ?? "";
    chars[i] = chars[j] ?? "";
    chars[j] = tmp;
  }

  return chars.join("");
}

function formatCrackTime(entropyBits: number): string {
  // Assume offline GPU cluster at 10^10 guesses/sec
  const seconds = Math.pow(2, entropyBits) / 1e10;
  if (seconds < 60) return "Under 1 minute";
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hours`;
  if (seconds < 86400 * 365) return `${Math.round(seconds / 86400)} days`;
  const years = seconds / (86400 * 365);
  if (years < 1000) return `${Math.round(years)} years`;
  if (years < 1e6) return `${Math.round(years / 1000)}k years`;
  if (years < 1e9) return `${Math.round(years / 1e6)}M years`;
  return "Centuries+";
}

export function evaluatePasswordStrength(password: string): PasswordStrengthReport {
  const warnings: string[] = [];

  if (!password) {
    return {
      entropyBits: 0,
      score: 0,
      tier: "Weak",
      crackTimeLabel: "Instant",
      warnings: ["Password is empty"],
    };
  }

  let poolSize = 0;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasDigit) poolSize += 10;
  if (hasSymbol) poolSize += 32;

  const uniqueChars = new Set(password).size;
  const rawEntropy = poolSize > 0 ? password.length * Math.log2(poolSize) : 0;
  const repetitionFactor = Math.min(1, uniqueChars / Math.max(1, password.length * 0.65));
  const entropyBits = Math.round(rawEntropy * (0.65 + 0.35 * repetitionFactor));

  if (password.length < 12) {
    warnings.push("Use at least 12 characters for self-hosted admin logins");
  }
  if (!hasUpper || !hasLower) {
    warnings.push("Mix uppercase and lowercase letters");
  }
  if (!hasDigit) {
    warnings.push("Add at least one number");
  }
  if (!hasSymbol && password.length < 18) {
    warnings.push("Add symbols or lengthen passphrase to 18+ characters");
  }
  if (/(.)\1{2,}/.test(password)) {
    warnings.push("Avoid repeated character runs");
  }

  let tier: PasswordStrengthTier = "Weak";
  let score = 1;
  if (entropyBits >= 85 && password.length >= 16) {
    tier = "Very Strong";
    score = 4;
  } else if (entropyBits >= 62 && password.length >= 12) {
    tier = "Strong";
    score = 3;
  } else if (entropyBits >= 42) {
    tier = "Fair";
    score = 2;
  }

  return {
    entropyBits,
    score,
    tier,
    crackTimeLabel: formatCrackTime(entropyBits),
    warnings,
  };
}
