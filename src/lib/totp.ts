const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] ?? 0;
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(input: string): Uint8Array {
  const cleaned = input.replace(/[\s=-]/g, "").toUpperCase();
  if (!cleaned || !/^[A-Z2-7]+$/.test(cleaned)) {
    throw new Error("Invalid Base32 input");
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned.charAt(i));
    if (idx === -1) {
      throw new Error("Invalid Base32 character");
    }
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

export function generateTotpSecret(byteLength = 20): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

function intToCounterBytes(counter: number): Uint8Array {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);
  return new Uint8Array(buffer);
}

async function computeHotp(
  secretBytes: Uint8Array,
  counter: number,
  digits = 6
): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    secretBytes as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );

  const counterBytes = intToCounterBytes(counter);
  const signature = new Uint8Array(
    await globalThis.crypto.subtle.sign("HMAC", key, counterBytes as BufferSource)
  );

  const lastByte = signature[signature.length - 1] ?? 0;
  const offset = lastByte & 0x0f;
  const binary =
    (((signature[offset] ?? 0) & 0x7f) << 24) |
    (((signature[offset + 1] ?? 0) & 0xff) << 16) |
    (((signature[offset + 2] ?? 0) & 0xff) << 8) |
    ((signature[offset + 3] ?? 0) & 0xff);

  const modulo = 10 ** digits;
  return (binary % modulo).toString().padStart(digits, "0");
}

export async function generateTotpCode(
  secret: string,
  timestampMs = Date.now(),
  period = 30,
  digits = 6
): Promise<{ code: string; remainingSeconds: number; period: number }> {
  const secretBytes = base32Decode(secret);
  const epochSeconds = Math.floor(timestampMs / 1000);
  const counter = Math.floor(epochSeconds / period);
  const remainingSeconds = period - (epochSeconds % period);
  const code = await computeHotp(secretBytes, counter, digits);

  return { code, remainingSeconds, period };
}

export async function verifyTotpCode(
  secret: string,
  submittedCode: string,
  windowSteps = 1,
  timestampMs = Date.now(),
  period = 30
): Promise<boolean> {
  const normalized = submittedCode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  let secretBytes: Uint8Array;
  try {
    secretBytes = base32Decode(secret);
  } catch {
    return false;
  }

  const baseCounter = Math.floor(Math.floor(timestampMs / 1000) / period);

  // Constant-time comparison across the drift window prevents timing leaks
  let matched = false;
  for (let drift = -windowSteps; drift <= windowSteps; drift++) {
    const candidate = await computeHotp(secretBytes, baseCounter + drift, 6);
    let diff = 0;
    for (let i = 0; i < 6; i++) {
      diff |= candidate.charCodeAt(i) ^ normalized.charCodeAt(i);
    }
    if (diff === 0) {
      matched = true;
    }
  }

  return matched;
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secret: string;
}): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  const issuer = encodeURIComponent(params.issuer);
  const cleanSecret = params.secret.replace(/[\s-]/g, "").toUpperCase();
  return `otpauth://totp/${label}?secret=${cleanSecret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateBackupCodes(count = 8): string[] {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const codes: string[] = [];

  for (let i = 0; i < count; i++) {
    const random = new Uint8Array(8);
    globalThis.crypto.getRandomValues(random);
    let segment = "";
    for (let j = 0; j < 8; j++) {
      const idx = (random[j] ?? 0) % chars.length;
      segment += chars.charAt(idx);
      if (j === 3) segment += "-";
    }
    codes.push(segment);
  }

  return codes;
}
