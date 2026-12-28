import crypto from "crypto";
import { getServerEnv } from "./env";

const SCRYPT_KEYLEN = 32;
const SCRYPT_N = 16384; // 2^14
const SCRYPT_R = 8;
const SCRYPT_P = 1;

function scryptDerive(
  secret: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function withPepper(password: string): string {
  const { OPS_AUTH_PEPPER } = getServerEnv();
  return `${password}:${OPS_AUTH_PEPPER}`;
}

export async function hashPasswordScrypt(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptDerive(withPepper(password), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });

  return `$scrypt$ln=14,r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

export async function verifyPasswordScrypt(
  password: string,
  encodedHash: string
): Promise<boolean> {
  const parts = encodedHash.split("$");
  // Expected: ["", "scrypt", "ln=14,r=8,p=1", "<salt>", "<hash>"]
  if (parts.length !== 5 || parts[1] !== "scrypt") {
    return false;
  }

  const saltB64 = parts[3] ?? "";
  const hashB64 = parts[4] ?? "";
  if (!saltB64 || !hashB64) return false;

  try {
    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    const derived = await scryptDerive(
      withPepper(password),
      salt,
      expected.length,
      {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
      }
    );

    if (derived.length !== expected.length) {
      return false;
    }

    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sha256Fingerprint(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Compare against self to preserve constant-time branch work
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
